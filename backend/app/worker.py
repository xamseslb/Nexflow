# Kommandolinjeinngang for planlagt bedriftsimport og oppdatering av kundekort.
# Bruker en begrenset databaserolle; batchgrenser hindrer ubegrensede kjøringer.

"""Refresh B2B customer cards using the restricted worker login."""

import argparse
import json
import time
from datetime import datetime, timedelta, timezone
from uuid import UUID

import httpx
from sqlalchemy import String, cast, create_engine, or_, select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from .company_registry import company_data, match_company
from .config import settings
from .deployment import check_production
from .discovery_import import run_discovery_once
from .models import Job, Lead


# SEKSJON: Neste kjøring. Delvis kildefeil bruker avgrenset backoff før normal dagsrytme.
def schedule(job, partial=False):
    now = datetime.now(timezone.utc)
    job.status = "pending"
    if partial:
        job.attempts += 1
        job.last_error = "A company data source is temporarily unavailable"
        if job.attempts < 5:
            job.available_at = now + timedelta(minutes=5 * 2 ** (job.attempts - 1))
            return
    else:
        job.last_error = None
    job.attempts = 0
    job.available_at = now + timedelta(days=1)


# SEKSJON: Behandle én berikelsesjobb. Jobblås og leadoppdatering deler transaksjon.
def run_once(engine, client: httpx.Client) -> bool:
    with Session(engine) as db, db.begin():
        unsafe = db.scalar(
            text("SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname = current_user")
        )
        if unsafe:
            raise RuntimeError("Worker requires a restricted login role")
        db.execute(text("SET LOCAL ROLE hub_worker"))
        # Existing missing-phone contacts get the new website lookup once, without
        # waiting a day or resetting daily discovery quotas. Normal retries remain bounded.
        unsearched = select(cast(Lead.id, String)).where(
            Lead.kind == "b2b",
            Lead.review_required.is_(True),
            Lead.status == "new",
            Lead.enrichment["website_phone_status"].astext.is_(None),
            Lead.enrichment["lookup_status"].astext == "ok",
        )
        # Keep the claim, updated facts and next due time in one transaction. Other workers skip this row.
        job = db.scalar(
            select(Job)
            .where(
                Job.kind == "brreg_enrichment",
                Job.status == "pending",
                or_(
                    Job.available_at <= datetime.now(timezone.utc),
                    Job.payload["lead_id"].astext.in_(unsearched),
                ),
            )
            .order_by(Job.available_at, Job.id)
            .with_for_update(skip_locked=True)
            .limit(1)
        )
        if not job:
            return False
        try:
            lead_id = UUID(job.payload["lead_id"])
        except (KeyError, TypeError, ValueError, AttributeError):
            job.status, job.last_error = "failed", "Invalid lead identifier"
            return True
        lead = db.scalar(
            select(Lead).where(
                Lead.id == lead_id,
                Lead.project_id == job.project_id,
                Lead.partner_id == job.partner_id,
                Lead.kind == "b2b",
            )
        )
        if not lead:
            job.status, job.last_error = "done", None
            return True
        try:
            number = lead.org_number or match_company(lead.company, client)
            if number:
                data = company_data(number, client, lead.enrichment)
            else:
                data = {
                    "lookup_status": "no_unique_match",
                    "fetched_at": datetime.now(timezone.utc).isoformat(),
                }
            # A seller may have refreshed this site while the batch was reading it.
            # Preserve that newer result without blocking calls during network I/O.
            previous_stamp = (lead.enrichment or {}).get("website_checked_at")
            db.refresh(lead, attribute_names=["enrichment"], with_for_update=True)
            latest = lead.enrichment or {}
            if (
                latest.get("website_checked_at") != previous_stamp
                and latest.get("organization_number") == number
            ):
                data = {
                    **{k: v for k, v in data.items() if not k.startswith("website_")},
                    **{k: v for k, v in latest.items() if k.startswith("website_")},
                }
            lead.enrichment = data
            if data.get("industry"):
                lead.industry = data["industry"][:120]
            if data.get("city"):
                lead.city = data["city"][:100]
            schedule(
                job,
                any(
                    data.get(key) == "temporary_error"
                    for key in ("roles_status", "accounts_status", "website_status")
                ),
            )
        except (httpx.HTTPError, OSError, ValueError, KeyError):
            db.refresh(lead, attribute_names=["enrichment"], with_for_update=True)
            lead.enrichment = {**(lead.enrichment or {}), "lookup_status": "temporary_error"}
            schedule(job, partial=True)
        except SQLAlchemyError:
            raise
        except Exception as exc:
            # One malformed source must not abort the batch. Back off this job only;
            # the type name is logged, never company data (logs are public).
            print(f"Enrichment job failed: {type(exc).__name__}", flush=True)
            lead.enrichment = {**(lead.enrichment or {}), "lookup_status": "temporary_error"}
            schedule(job, partial=True)
            job.last_error = "Unexpected error while refreshing company data"
        return True


# SEKSJON: Avgrenset batch for planlagt kjøring. Både antall jobber og tid begrenses.
def run_batch(engine, client, *, max_jobs=20, max_seconds=120, discover=False):
    """Drain due jobs without waiting; finish the current transaction before stopping.

    The time budget is checked between jobs. The scheduler must also impose a
    hard process timeout for a source or database that stops responding.
    """
    if max_jobs <= 0 or max_seconds <= 0:
        raise ValueError("Batch limits must be positive")
    started = time.monotonic()
    if discover:
        run_discovery_once(engine, client)
    processed = 0
    while processed < max_jobs:
        if time.monotonic() - started >= max_seconds:
            return {"processed": processed, "stop_reason": "time_limit"}
        if not run_once(engine, client):
            return {"processed": processed, "stop_reason": "queue_empty"}
        processed += 1
    return {"processed": processed, "stop_reason": "job_limit"}


def positive_int(value):
    number = int(value)
    if number <= 0:
        raise argparse.ArgumentTypeError("Must be greater than zero")
    return number


# SEKSJON: Kommandolinje og oppstartskontroll; eksterne kall bruker en delt HTTP-klient.
def main():
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--once", action="store_true")
    mode.add_argument(
        "--batch", action="store_true", help="Process due jobs and exit, without idle polling"
    )
    mode.add_argument(
        "--lookup",
        metavar="ORGNR",
        help="Read a company's current public facts without writing to the CRM",
    )
    parser.add_argument("--max-jobs", type=positive_int, default=20)
    parser.add_argument("--max-seconds", type=positive_int, default=120)
    parser.add_argument(
        "--discover",
        action="store_true",
        help="Search one configured project's next page before enrichment",
    )
    args = parser.parse_args()
    if not args.batch and (args.max_jobs != 20 or args.max_seconds != 120):
        parser.error("Batch limits require --batch")
    if args.discover and not args.batch:
        parser.error("--discover requires --batch")
    with httpx.Client(
        timeout=10, follow_redirects=False, headers={"User-Agent": "NexflowBot"}
    ) as client:
        if args.lookup:
            print(json.dumps(company_data(args.lookup, client), ensure_ascii=False, indent=2))
            return
        if not settings().worker_database_url:
            raise SystemExit("WORKER_DATABASE_URL is required")
        check_production(settings(), worker=True)
        engine = create_engine(
            settings().worker_database_url,
            pool_pre_ping=True,
            pool_size=2,
            connect_args={"connect_timeout": 10},
        )
        try:
            if args.batch:
                print(
                    json.dumps(
                        run_batch(
                            engine,
                            client,
                            max_jobs=args.max_jobs,
                            max_seconds=args.max_seconds,
                            discover=args.discover,
                        )
                    )
                )
                return
            while True:
                worked = run_once(engine, client)
                if args.once:
                    return
                time.sleep(1 if worked else 3)
        except SQLAlchemyError:
            # Public CI logs must never contain driver messages, SQL or lead data.
            raise SystemExit(
                "Worker database operation failed; check connection and role grants"
            ) from None
        finally:
            engine.dispose()


if __name__ == "__main__":
    main()
