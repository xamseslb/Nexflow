"""Internal meetings stay project-scoped and never become customer bookings."""

from datetime import datetime, timedelta, timezone
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.db import session
from app.main import app
from app.models import Meeting, Membership, TeamMeeting
from app.team_meetings import TeamMeetingCreate
from db_helpers import as_user


def meeting_body():
    start = datetime.now(timezone.utc) + timedelta(days=2)
    return {
        "title": "Ukens prioriteringer",
        "note": "Gjennomgang med teamet",
        "location": "Kontoret",
        "starts_at": start.isoformat(),
        "ends_at": (start + timedelta(hours=1)).isoformat(),
        "idempotency_key": str(uuid4()),
    }


@pytest.mark.parametrize("change", ["blank", "naive", "reversed", "too_long"])
def test_meeting_requires_title_timezone_and_bounded_duration(change):
    body = meeting_body()
    if change == "blank":
        body["title"] = "  "
    elif change == "naive":
        body["starts_at"] = "2030-01-01T09:00:00"
    elif change == "reversed":
        body["ends_at"] = body["starts_at"]
    else:
        body["ends_at"] = (
            datetime.fromisoformat(body["starts_at"]) + timedelta(hours=25)
        ).isoformat()
    with pytest.raises(ValidationError):
        TeamMeetingCreate(**body)


@pytest.mark.postgres
def test_internal_meeting_permissions_retry_edit_and_cancel(tenant_data):
    engine, users, partners, projects, lead_id = tenant_data
    leader, seller, outsider = users
    project = projects[0]
    with Session(engine) as db, db.begin():
        db.get(Membership, (project, leader)).role = "leader"
        customer_meetings_before = db.scalar(
            select(func.count()).select_from(Meeting).where(Meeting.project_id == project)
        )
    actor = leader

    def scoped_session():
        with as_user(engine, actor) as db:
            yield db

    app.dependency_overrides[session] = scoped_session
    try:
        client = TestClient(app)
        root = f"/api/v1/projects/{project}/team-meetings"
        body = meeting_body()
        actor = seller
        assert client.post(root, json=body).status_code == 403
        actor = leader
        past = datetime.now(timezone.utc) - timedelta(days=1)
        assert (
            client.post(
                root,
                json={
                    **body,
                    "starts_at": past.isoformat(),
                    "ends_at": (past + timedelta(hours=1)).isoformat(),
                },
            ).status_code
            == 422
        )
        created = client.post(root, json=body)
        assert created.status_code == 201, created.text
        meeting = created.json()
        assert client.post(root, json=body).json()["id"] == meeting["id"]
        assert client.post(root, json={**body, "title": "Different"}).status_code == 409
        path = f"{root}/{meeting['id']}"
        changes = {key: value for key, value in body.items() if key != "idempotency_key"}
        changes.update(expected_version=1, title="Ny agenda")

        actor = outsider
        assert client.get(root).status_code == 403
        with as_user(engine, outsider) as db:
            assert db.scalar(select(TeamMeeting)) is None
        actor = seller
        assert len(client.get(root).json()["items"]) == 1
        assert client.patch(path, json=changes).status_code == 403
        # RLS independently denies direct writes by a seller.
        with as_user(engine, seller) as db:
            result = db.execute(update(TeamMeeting).values(title="Not allowed"))
            assert result.rowcount == 0

        actor = leader
        edited = client.patch(path, json=changes)
        assert edited.status_code == 200, edited.text
        assert edited.json()["version"] == 2
        assert client.patch(path, json=changes).status_code == 409
        cancelled = client.patch(
            path, json={**changes, "expected_version": 2, "status": "cancelled"}
        )
        assert cancelled.status_code == 200, cancelled.text
        assert client.get(root).json()["items"] == []
        history = client.get(root + "?history=true").json()["items"]
        assert len(history) == 1
        assert history[0]["status"] == "cancelled"
        assert client.patch(path, json={**changes, "expected_version": 3}).status_code == 409
        with Session(engine) as db:
            assert (
                db.scalar(
                    select(func.count()).select_from(Meeting).where(Meeting.project_id == project)
                )
                == customer_meetings_before
            )
    finally:
        app.dependency_overrides.pop(session)
