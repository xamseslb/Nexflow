"""Recheck a registered website for an active B2B lead, without changing call state."""

import re
from datetime import datetime, timedelta, timezone
from threading import BoundedSemaphore
from uuid import UUID

import httpx
from fastapi import APIRouter, HTTPException
from sqlalchemy import text
from sqlalchemy.orm import Session

from .company_registry import ENTITIES, get_json, public_facts
from .company_site import website_data
from .project_access import Db, OPERATORS, lead_for, project_access

router = APIRouter(prefix="/api/v1")
# Keep capacity for calls and orders even when a site responds slowly.
_slot = BoundedSemaphore(1)


def fresh(info, force):
    try:
        stamp = datetime.fromisoformat(info.get("website_checked_at", ""))
        age = datetime.now(timezone.utc) - stamp
    except (TypeError, ValueError):
        return False
    if age < timedelta(0):
        return False
    if age < timedelta(seconds=20):
        return True
    if force or age > timedelta(days=7):
        return False
    review = public_facts(info).get("website_review") or {}
    return info.get("website_status") in {"restricted", "missing", "unsupported"} or (
        info.get("website_status") in {"ok", "no_text"}
        and ("layout" in review or review.get("layout_status") == "unavailable")
    )


def allowed(db, project_id, lead_id, *, lock=False):
    project = project_access(db, project_id, OPERATORS - {"booker"})
    lead = lead_for(db, project_id, lead_id, lock=lock)
    if (
        not project.active
        or lead.kind != "b2b"
        or lead.blocked
        or lead.review_required
        or lead.last_decline_reason == "do_not_contact"
    ):
        raise HTTPException(403, "Nettsidesjekk er ikke tilgjengelig for denne kunden.")
    number = lead.org_number or (lead.enrichment or {}).get("organization_number")
    if not isinstance(number, str) or not re.fullmatch(r"[0-9]{9}", number):
        raise HTTPException(422, "Mangler bekreftet organisasjonsnummer.")
    return lead, number


def inspect_site(number):
    try:
        with httpx.Client(
            timeout=5, trust_env=False, headers={"User-Agent": "NexflowBot"}
        ) as client:
            row = get_json(client, f"{ENTITIES}/{number}")
        if (
            not isinstance(row, dict)
            or row.get("organisasjonsnummer") != number
            or row.get("slettedato")
        ):
            raise HTTPException(422, "Kunne ikke bekrefte bedriften i Enhetsregisteret.")
        result = website_data(row.get("hjemmeside"))
    except (httpx.HTTPError, OSError, ValueError):
        raise HTTPException(
            502, "Fikk ikke kontakt med registeret eller nettsiden. Prøv igjen senere."
        ) from None
    status = result.get("website_status")
    if status not in {"ok", "no_text"} or "website_review" not in public_facts(result):
        reason = {
            "restricted": "Nettsiden tillater ikke automatisk sjekk.",
            "missing": "Ingen nettside registrert i Enhetsregisteret.",
        }.get(status, "Kunne ikke lese nettsiden. Prøv igjen senere.")
        raise HTTPException(422, reason)
    return result


@router.post("/projects/{project_id}/leads/{lead_id}/website-review")
def refresh_website(project_id: UUID, lead_id: UUID, force: bool = False, db: Session = Db):
    lead, number = allowed(db, project_id, lead_id)
    previous = lead.enrichment or {}
    if fresh(previous, force):
        return {"updated": False, "enrichment": public_facts(previous)}
    busy = HTTPException(429, "En annen analyse pågår. Prøv igjen om litt.")
    if not db.scalar(
        text("SELECT pg_try_advisory_xact_lock(hashtextextended(:key, 0))"),
        {"key": "website:" + number},
    ) or not _slot.acquire(blocking=False):
        raise busy
    try:
        result = inspect_site(number)
    finally:
        _slot.release()
    # Don't hold a row lock while waiting on third parties. Re-read membership,
    # restrictions and current facts before merging the website fields.
    db.expire_all()
    lead, current = allowed(db, project_id, lead_id, lock=True)
    info = lead.enrichment or {}
    if current != number or info.get("website_checked_at") != previous.get("website_checked_at"):
        raise HTTPException(409, "Kundekortet ble endret under sjekken. Prøv igjen.")
    lead.enrichment = {
        **info,
        **result,
        "organization_number": number,
        "website_checked_at": datetime.now(timezone.utc).isoformat(),
    }
    return {"updated": True, "enrichment": public_facts(lead.enrichment)}
