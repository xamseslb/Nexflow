"""Stored visit itineraries. Assignment never bypasses existing customer access.

No geocoder, distance estimate or external routing request runs in this module.
The manager reviews the proposed stop order before publishing it to a seller.
"""

from typing import Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query
from pydantic import Field, model_validator
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from .call_lists import validate_assignee
from .leads import lead_payload
from .models import Lead, Membership
from .project_access import MANAGERS, OPERATORS, Db, audit, now, project_access
from .schemas import Input
from .visit_models import VisitRoute, VisitStop
from .workspace import require_assignee_access

router = APIRouter(prefix="/api/v1/projects/{project_id}/visit-routes")


class RouteCreate(Input):
    name: str = Field(min_length=1, max_length=100)
    city: str = Field(min_length=1, max_length=100)
    mode: Literal["walk", "drive"] = "walk"
    note: str = Field(default="", max_length=2000)
    assignee_id: UUID | None = None
    lead_ids: list[UUID] = Field(min_length=1, max_length=50)
    idempotency_key: UUID

    @model_validator(mode="after")
    def unique_stops(self):
        if len(self.lead_ids) != len(set(self.lead_ids)):
            raise ValueError("En kunde kan bare forekomme én gang i ruten")
        return self


class RouteUpdate(Input):
    expected_revision: int = Field(ge=1)
    assignee_id: UUID | None
    active: bool


class StopUpdate(Input):
    status: Literal["visited", "skipped"]


def route_for(db, project_id, route_id, lock=False):
    if lock:
        # Row-level UPDATE policy is manager-only; FOR UPDATE would hide the route
        # from its seller. Share an advisory lock for assignment and visit completion.
        db.execute(
            text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"),
            {"key": f"visit-route:{project_id}:{route_id}"},
        )
    query = select(VisitRoute).where(VisitRoute.project_id == project_id, VisitRoute.id == route_id)
    route = db.scalar(query)
    role = db.get(Membership, (project_id, db.info["user_id"])).role
    if not route or (
        role not in MANAGERS and (not route.active or route.assignee_id != db.info["user_id"])
    ):
        raise HTTPException(404, "Besøksruten finnes ikke i arbeidsområdet ditt")
    return route


def payload(db, route):
    # A revoked customer/list assignment takes effect immediately, even for a saved route.
    rows = db.execute(
        select(VisitStop, Lead)
        .join(Lead, Lead.id == VisitStop.lead_id)
        .where(VisitStop.route_id == route.id, VisitStop.project_id == route.project_id)
        .order_by(VisitStop.position)
    ).all()
    return {
        key: getattr(route, key)
        for key in ("id", "name", "city", "mode", "note", "assignee_id", "active", "revision")
    } | {
        "stops": [
            {
                "id": stop.id,
                "position": stop.position,
                "status": stop.status,
                "completed_at": stop.completed_at,
                "lead": lead_payload(lead),
            }
            for stop, lead in rows
        ],
        "planned_stops": len(route.initial_request["lead_ids"]),
    }


@router.get("")
def routes(project_id: UUID, offset: int = Query(0, ge=0, le=10000), db: Session = Db):
    project_access(db, project_id, OPERATORS)
    query = select(VisitRoute).where(VisitRoute.project_id == project_id)
    if db.get(Membership, (project_id, db.info["user_id"])).role not in MANAGERS:
        query = query.where(
            VisitRoute.assignee_id == db.info["user_id"], VisitRoute.active.is_(True)
        )
    rows = list(
        db.scalars(
            query.order_by(VisitRoute.created_at.desc(), VisitRoute.id).offset(offset).limit(21)
        )
    )
    return {
        "items": [payload(db, row) for row in rows[:20]],
        "has_more": len(rows) > 20 and offset < 10000,
    }


@router.post("", status_code=201)
def create_route(project_id: UUID, body: RouteCreate, db: Session = Db):
    project = project_access(db, project_id, MANAGERS)
    if not project.active:
        raise HTTPException(409, "Prosjektet er pauset")
    uid = db.info["user_id"]
    db.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"),
        {"key": f"visit-route:{project_id}:{uid}:{body.idempotency_key}"},
    )
    snapshot = body.model_dump(mode="json", exclude={"idempotency_key"})
    previous = db.scalar(
        select(VisitRoute).where(
            VisitRoute.project_id == project_id,
            VisitRoute.created_by == uid,
            VisitRoute.idempotency_key == body.idempotency_key,
        )
    )
    if previous:
        if previous.initial_request != snapshot:
            raise HTTPException(409, "Nøkkelen er allerede brukt til en annen besøksrute")
        return payload(db, previous)
    validate_assignee(db, project_id, body.assignee_id)
    leads = list(
        db.scalars(
            select(Lead)
            .where(Lead.project_id == project_id, Lead.id.in_(body.lead_ids))
            .order_by(Lead.id)
            .with_for_update()
        )
    )
    if len(leads) != len(body.lead_ids):
        raise HTTPException(404, "En valgt kunde finnes ikke i prosjektet")
    if any(lead.blocked or lead.status in ("sold", "declined") for lead in leads):
        raise HTTPException(409, "Fjern avsluttede eller kontaktreserverte kunder fra besøksruten")
    if any(lead.city.strip().casefold() != body.city.strip().casefold() for lead in leads):
        raise HTTPException(422, "Velg kunder fra samme sted i denne besøksplanen")
    if body.assignee_id:
        for lead in leads:
            require_assignee_access(db, project_id, lead.id, body.assignee_id)
    route = VisitRoute(
        project_id=project_id,
        partner_id=project.partner_id,
        created_by=uid,
        initial_request=snapshot,
        **body.model_dump(exclude={"lead_ids"}),
    )
    db.add(route)
    db.flush()
    for position, lead_id in enumerate(body.lead_ids, 1):
        db.add(
            VisitStop(
                project_id=project_id,
                partner_id=project.partner_id,
                route_id=route.id,
                lead_id=lead_id,
                position=position,
            )
        )
    db.flush()
    audit(db, project, "visit_route.created", route.id)
    return payload(db, route)


@router.patch("/{route_id}")
def assign_route(project_id: UUID, route_id: UUID, body: RouteUpdate, db: Session = Db):
    project = project_access(db, project_id, MANAGERS)
    route = route_for(db, project_id, route_id, lock=True)
    if not project.active:
        raise HTTPException(409, "Prosjektet er pauset")
    if route.revision != body.expected_revision:
        raise HTTPException(409, "Ruten er endret. Oppdater før du lagrer på nytt.")
    validate_assignee(db, project_id, body.assignee_id)
    if body.assignee_id and body.active:
        for lead_id in db.scalars(select(VisitStop.lead_id).where(VisitStop.route_id == route_id)):
            require_assignee_access(db, project_id, lead_id, body.assignee_id)
    route.assignee_id, route.active = body.assignee_id, body.active
    route.revision += 1
    audit(
        db,
        project,
        "visit_route.assigned",
        route.id,
        {"assignee_id": str(body.assignee_id) if body.assignee_id else None, "active": body.active},
    )
    return payload(db, route)


@router.patch("/{route_id}/stops/{stop_id}")
def complete_stop(
    project_id: UUID, route_id: UUID, stop_id: UUID, body: StopUpdate, db: Session = Db
):
    project = project_access(db, project_id, OPERATORS)
    route = route_for(db, project_id, route_id, lock=True)
    if not project.active or not route.active:
        raise HTTPException(409, "Besøksruten er pauset")
    stop = db.scalar(
        select(VisitStop)
        .where(
            VisitStop.id == stop_id,
            VisitStop.route_id == route_id,
            VisitStop.project_id == project_id,
        )
        .with_for_update()
    )
    if not stop:
        raise HTTPException(404, "Stoppet er ikke tilgjengelig")
    lead = db.scalar(select(Lead).where(Lead.id == stop.lead_id, Lead.project_id == project_id))
    if not lead or lead.blocked:
        raise HTTPException(409, "Kunden er ikke tilgjengelig for besøk")
    if stop.status != "pending" and stop.status != body.status:
        raise HTTPException(409, "Stoppet er allerede avsluttet")
    if stop.status == "pending":
        stop.status, stop.completed_at = body.status, now()
        audit(db, project, f"visit_stop.{body.status}", stop.id)
    return payload(db, route)
