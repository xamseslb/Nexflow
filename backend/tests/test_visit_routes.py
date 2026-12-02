"""Exercise publishing, immediate revocation and tenant isolation as the real API role."""

from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.db import session
from app.main import app
from app.models import CallList, Lead, Membership
from app.visit_models import VisitRoute, VisitStop
from db_helpers import as_user

pytestmark = pytest.mark.postgres


def test_leader_publishes_route_and_revokes_access(tenant_data):
    engine, users, partners, projects, lead_id = tenant_data
    leader, seller, outsider = users
    project = projects[0]
    with Session(engine) as db, db.begin():
        db.get(Membership, (project, leader)).role = "leader"
        db.get(Lead, lead_id).city = "Oslo"
    actor = leader

    def scoped_session():
        with as_user(engine, actor) as db:
            yield db

    app.dependency_overrides[session] = scoped_session
    try:
        client = TestClient(app)
        root = f"/api/v1/projects/{project}/visit-routes"
        body = {
            "name": "Oslo tirsdag",
            "city": "OSLO",
            "mode": "walk",
            "lead_ids": [str(lead_id)],
            "idempotency_key": str(uuid4()),
            "assignee_id": str(seller),
        }
        actor = seller
        assert client.post(root, json=body).status_code == 403
        actor = leader
        assert client.post(root, json={**body, "lead_ids": [str(lead_id)] * 2}).status_code == 422
        assert client.post(root, json={**body, "city": "Bergen"}).status_code == 422
        created = client.post(root, json=body)
        assert created.status_code == 201, created.text
        route = created.json()
        assert client.post(root, json=body).json()["id"] == route["id"]
        assert client.post(root, json={**body, "name": "Other"}).status_code == 409
        path = f"{root}/{route['id']}"
        actor = outsider
        assert client.get(root).status_code == 403
        with as_user(engine, outsider) as db:
            assert db.scalar(select(VisitRoute)) is None
            assert db.scalar(select(VisitStop)) is None
        actor = seller
        assert len(client.get(root).json()["items"]) == 1
        assert (
            client.patch(
                path, json={"expected_revision": 1, "assignee_id": None, "active": True}
            ).status_code
            == 403
        )
        stop_path = f"{path}/stops/{route['stops'][0]['id']}"
        assert client.patch(stop_path, json={"status": "visited"}).is_success
        assert client.patch(stop_path, json={"status": "visited"}).is_success
        assert client.patch(stop_path, json={"status": "skipped"}).status_code == 409
        actor = leader
        assert client.patch(
            path, json={"expected_revision": 1, "assignee_id": None, "active": True}
        ).is_success
        assert (
            client.patch(
                path, json={"expected_revision": 1, "assignee_id": str(seller), "active": True}
            ).status_code
            == 409
        )
        actor = seller
        assert client.get(root).json()["items"] == []
        assert client.patch(stop_path, json={"status": "visited"}).status_code == 404
    finally:
        app.dependency_overrides.pop(session)


def test_route_assignment_does_not_grant_other_sellers_customers(tenant_data):
    engine, users, partners, projects, lead_id = tenant_data
    leader, seller, outsider = users
    project = projects[0]
    with Session(engine) as db, db.begin():
        db.get(Membership, (project, leader)).role = "leader"
        queue = CallList(
            project_id=project,
            partner_id=partners[0],
            name="Private",
            category="cold",
            assignee_id=leader,
        )
        db.add(queue)
        db.flush()
        lead = db.get(Lead, lead_id)
        lead.city, lead.call_list_id = "Oslo", queue.id

    def scoped_session():
        with as_user(engine, leader) as db:
            yield db

    app.dependency_overrides[session] = scoped_session
    try:
        client = TestClient(app)
        root = f"/api/v1/projects/{project}/visit-routes"
        body = {
            "name": "Private route",
            "city": "Oslo",
            "lead_ids": [str(lead_id)],
            "idempotency_key": str(uuid4()),
            "assignee_id": str(seller),
        }
        assert client.post(root, json=body).status_code == 422
        body["assignee_id"] = str(leader)
        assert client.post(root, json=body).status_code == 201
        # Database policies also protect direct queries, not just the HTTP endpoints.
        with as_user(engine, seller) as db:
            assert db.scalar(select(VisitRoute)) is None
            assert db.scalar(select(VisitStop)) is None
        with Session(engine) as db, db.begin():
            db.get(Lead, lead_id).blocked = True
        assert client.post(root, json={**body, "idempotency_key": str(uuid4())}).status_code == 409
    finally:
        app.dependency_overrides.pop(session)
