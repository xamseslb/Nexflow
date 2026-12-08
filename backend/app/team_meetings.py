"""Internal project meetings, separate from lead reservations and customer bookings.

All operators in a project can read its internal meetings. Only leaders/admins
manage them; cancelling retains the record. No external invitation is sent.
"""

from datetime import timedelta
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query
from pydantic import AwareDatetime, Field, model_validator
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from .models import TeamMeeting
from .project_access import MANAGERS, OPERATORS, Db, audit, now, project_access
from .schemas import Input

router = APIRouter(prefix="/api/v1/projects/{project_id}/team-meetings")


class MeetingFields(Input):
    title: str = Field(min_length=1, max_length=160)
    note: str = Field(default="", max_length=4000)
    location: str = Field(default="", max_length=300)
    starts_at: AwareDatetime
    ends_at: AwareDatetime

    @model_validator(mode="after")
    def valid_interval(self):
        if not timedelta(0) < self.ends_at - self.starts_at <= timedelta(hours=24):
            raise ValueError("Møtet må vare mellom ett øyeblikk og 24 timer")
        return self


class TeamMeetingCreate(MeetingFields):
    idempotency_key: UUID


class TeamMeetingUpdate(MeetingFields):
    expected_version: int = Field(ge=1)
    status: Literal["planned", "cancelled"] = "planned"


def payload(row):
    return {
        key: getattr(row, key)
        for key in ("id", "title", "note", "location", "starts_at", "ends_at", "status", "version")
    }


@router.get("")
def list_meetings(
    project_id: UUID,
    history: bool = False,
    offset: int = Query(0, ge=0, le=10000),
    db: Session = Db,
):
    project_access(db, project_id, OPERATORS)
    query = select(TeamMeeting).where(TeamMeeting.project_id == project_id)
    if not history:
        query = query.where(TeamMeeting.status == "planned", TeamMeeting.ends_at >= now())
    rows = list(
        db.scalars(query.order_by(TeamMeeting.starts_at, TeamMeeting.id).offset(offset).limit(51))
    )
    return {"items": [payload(row) for row in rows[:50]], "has_more": len(rows) > 50}


@router.post("", status_code=201)
def create_meeting(project_id: UUID, body: TeamMeetingCreate, db: Session = Db):
    project = project_access(db, project_id, MANAGERS)
    if not project.active:
        raise HTTPException(409, "Prosjektet er pauset")
    actor = db.info["user_id"]
    db.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"),
        {"key": f"team-meeting:{project_id}:{actor}:{body.idempotency_key}"},
    )
    snapshot = body.model_dump(mode="json", exclude={"idempotency_key"})
    previous = db.scalar(
        select(TeamMeeting).where(
            TeamMeeting.project_id == project_id,
            TeamMeeting.created_by == actor,
            TeamMeeting.idempotency_key == body.idempotency_key,
        )
    )
    if previous:
        if previous.initial_request != snapshot:
            raise HTTPException(409, "Nøkkelen er allerede brukt til et annet teammøte")
        return payload(previous)
    if body.starts_at <= now():
        raise HTTPException(422, "Velg et fremtidig møtetidspunkt")
    row = TeamMeeting(
        project_id=project_id,
        partner_id=project.partner_id,
        created_by=actor,
        initial_request=snapshot,
        status="planned",
        version=1,
        **body.model_dump(),
    )
    db.add(row)
    db.flush()
    audit(db, project, "team_meeting.created", row.id)
    return payload(row)


@router.patch("/{meeting_id}")
def update_meeting(project_id: UUID, meeting_id: UUID, body: TeamMeetingUpdate, db: Session = Db):
    project = project_access(db, project_id, MANAGERS)
    if not project.active:
        raise HTTPException(409, "Prosjektet er pauset")
    row = db.scalar(
        select(TeamMeeting)
        .where(TeamMeeting.project_id == project_id, TeamMeeting.id == meeting_id)
        .with_for_update()
    )
    if not row:
        raise HTTPException(404, "Teammøtet finnes ikke")
    if row.version != body.expected_version:
        raise HTTPException(409, "Møtet er endret. Oppdater siden og prøv igjen.")
    if row.status == "cancelled":
        raise HTTPException(409, "Møtet er allerede avlyst")
    if body.status == "planned" and body.starts_at <= now():
        raise HTTPException(422, "Velg et fremtidig møtetidspunkt")
    for key, value in body.model_dump(exclude={"expected_version"}).items():
        setattr(row, key, value)
    row.version += 1
    audit(
        db,
        project,
        "team_meeting." + ("cancelled" if row.status == "cancelled" else "updated"),
        row.id,
    )
    return payload(row)
