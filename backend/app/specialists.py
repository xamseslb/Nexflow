"""Seller requests -> leader triage -> specialist work. Desired time is not a booking."""

from typing import Literal
from uuid import UUID
from fastapi import APIRouter, HTTPException, Query
from pydantic import AwareDatetime, Field
from sqlalchemy import select, text
from sqlalchemy.orm import Session
from .commerce import request_digest, write_project
from .models import Membership, Product
from .project_access import Db, MANAGERS, OPERATORS, audit, lead_for, now, project_access
from .schemas import Input
from .specialist_models import SpecialistRequest

router = APIRouter(prefix="/api/v1/projects/{project_id}/specialist-requests")


class ReferralCreate(Input):
    lead_id: UUID
    service_id: UUID
    need: str = Field(min_length=3, max_length=2000)
    question: str = Field(min_length=3, max_length=1000)
    preferred_at: AwareDatetime | None = None
    preferred_note: str = Field(default="", max_length=500)
    idempotency_key: UUID


class ReferralUpdate(Input):
    expected_version: int = Field(ge=1)
    assignee_id: UUID | None = None
    status: Literal["pending", "assigned", "done", "cancelled"]
    resolution: str = Field(default="", max_length=2000)


def payload(row, db):
    return {
        "can_manage": db.get(Membership, (row.project_id, db.info["user_id"])).role in MANAGERS
        or row.assignee_id == db.info["user_id"],
        **{
            key: getattr(row, key)
            for key in (
                "id",
                "lead_id",
                "service_id",
                "service_name",
                "customer",
                "created_by",
                "assignee_id",
                "need",
                "question",
                "preferred_at",
                "preferred_note",
                "status",
                "resolution",
                "version",
                "created_at",
            )
        },
    }


@router.get("")
def requests(
    project_id: UUID,
    db: Session = Db,
    lead_id: UUID | None = None,
    page: int = Query(0, ge=0),
    status: Literal["open", "all"] = "open",
):
    project_access(db, project_id, OPERATORS)
    query = select(SpecialistRequest).where(SpecialistRequest.project_id == project_id)
    if lead_id:
        lead_for(db, project_id, lead_id)
        query = query.where(SpecialistRequest.lead_id == lead_id)
    if status == "open":
        query = query.where(SpecialistRequest.status.in_(("pending", "assigned")))
    rows = list(
        db.scalars(
            query.order_by(SpecialistRequest.created_at, SpecialistRequest.id)
            .offset(page * 30)
            .limit(31)
        )
    )
    return {"items": [payload(r, db) for r in rows[:30]], "has_more": len(rows) > 30}


@router.post("", status_code=201)
def create(project_id: UUID, body: ReferralCreate, db: Session = Db):
    project = write_project(db, project_id)
    lead = lead_for(db, project_id, body.lead_id)
    actor = db.info["user_id"]
    digest = request_digest(body)
    db.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:key,0))"),
        {"key": f"specialist:{project_id}:{actor}:{body.idempotency_key}"},
    )
    existing = db.scalar(
        select(SpecialistRequest).where(
            SpecialistRequest.project_id == project_id,
            SpecialistRequest.created_by == actor,
            SpecialistRequest.idempotency_key == body.idempotency_key,
        )
    )
    if existing:
        if existing.request_digest != digest:
            raise HTTPException(409, "Nøkkelen er brukt til en annen forespørsel")
        return payload(existing, db)
    if lead.blocked or lead.status == "declined":
        raise HTTPException(409, "Kunden er avslått eller sperret for kontakt")
    service = db.scalar(
        select(Product).where(
            Product.id == body.service_id, Product.project_id == project_id, Product.active
        )
    )
    if not service:
        raise HTTPException(422, "Velg en aktiv tjeneste fra prosjektet")
    if body.preferred_at and body.preferred_at <= now():
        raise HTTPException(422, "Ønsket tidspunkt må være i fremtiden")
    row = SpecialistRequest(
        project_id=project_id,
        partner_id=project.partner_id,
        created_by=actor,
        service_name=service.name,
        request_digest=digest,
        customer={"company": lead.company, "industry": lead.industry, "city": lead.city},
        **body.model_dump(),
    )
    db.add(row)
    db.flush()
    audit(db, project, "specialist.requested", row.id)
    return payload(row, db)


@router.patch("/{request_id}")
def update(project_id: UUID, request_id: UUID, body: ReferralUpdate, db: Session = Db):
    project = write_project(db, project_id)
    row = db.scalar(
        select(SpecialistRequest)
        .where(SpecialistRequest.id == request_id, SpecialistRequest.project_id == project_id)
        .with_for_update()
    )
    if not row:
        raise HTTPException(404, "Forespørselen finnes ikke i arbeidsområdet ditt")
    manager = db.get(Membership, (project_id, db.info["user_id"])).role in MANAGERS
    if not manager and (
        row.assignee_id != db.info["user_id"]
        or body.assignee_id != row.assignee_id
        or body.status not in ("done", "cancelled")
    ):
        raise HTTPException(403, "Bare lederen kan fordele forespørsler")
    if row.version != body.expected_version:
        raise HTTPException(409, "Forespørselen er endret. Oppdater før du lagrer.")
    if row.status in ("done", "cancelled"):
        raise HTTPException(409, "Forespørselen er avsluttet. Opprett en ny ved nytt behov.")
    if body.status == "assigned" and not body.assignee_id:
        raise HTTPException(422, "Velg en ansvarlig spesialist")
    if body.assignee_id:
        member = db.get(Membership, (project_id, body.assignee_id))
        if not member or not member.active or member.role not in OPERATORS:
            raise HTTPException(422, "Velg en aktiv medarbeider i prosjektet")
    if body.status in ("done", "cancelled") and len(body.resolution) < 3:
        raise HTTPException(422, "Beskriv resultatet av oppfølgingen")
    row.assignee_id = body.assignee_id if body.status != "pending" else None
    row.status, row.resolution = body.status, body.resolution
    row.version += 1
    audit(
        db,
        project,
        "specialist.updated",
        row.id,
        {"status": row.status, "assignee_id": str(row.assignee_id) if row.assignee_id else None},
    )
    return payload(row, db)
