"""Real PostgreSQL tests: handoff access, retries, dates and rejection categories."""

from datetime import timedelta
from uuid import uuid4
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session
from db_helpers import as_user
from app.db import session
from app.main import app
from app.models import Lead, Membership, Product, CallList, Call, QualityFlag
from app.project_access import now

pytestmark = pytest.mark.postgres


@pytest.fixture
def workspace(tenant_data):
    engine, users, partners, projects, lead = tenant_data
    actor = [users[0]]

    def scoped_session():
        with as_user(engine, actor[0]) as db:
            yield db

    app.dependency_overrides[session] = scoped_session
    with Session(engine) as db, db.begin():
        db.add(Membership(project_id=projects[0], user_id=users[2], role="leader"))
        product = Product(
            project_id=projects[0],
            partner_id=partners[0],
            name="Nettside",
            price_ore=100000,
            hub_bps=0,
            seller_bps=0,
        )
        queue = CallList(
            project_id=projects[0],
            partner_id=partners[0],
            name="Selgerens private kø",
            category="cold",
            assignee_id=users[0],
        )
        db.add_all([product, queue])
        db.flush()
        db.get(Lead, lead).call_list_id = queue.id
        product_id, queue_id = product.id, queue.id
    try:
        yield TestClient(app), actor, tenant_data, product_id, queue_id
    finally:
        app.dependency_overrides.pop(session)


def test_specialists_are_independent_and_only_assigned_recipient_can_act(workspace):
    client, actor, (engine, users, _, projects, lead), product, queue = workspace
    root = f"/api/v1/projects/{projects[0]}"
    body = {
        "lead_id": str(lead),
        "service_id": str(product),
        "need": "Nettside og kontaktskjema",
        "question": "Hvilke sider trenger kunden?",
        "preferred_at": (now() + timedelta(days=7)).isoformat(),
        "idempotency_key": str(uuid4()),
    }
    first = client.post(root + "/specialist-requests", json=body)
    assert first.status_code == 201, first.text
    referral = first.json()
    assert client.post(root + "/specialist-requests", json=body).json()["id"] == referral["id"]
    assert (
        client.post(
            root + "/specialist-requests", json={**body, "need": "Endret behov"}
        ).status_code
        == 409
    )
    second = client.post(
        root + "/specialist-requests",
        json={**body, "idempotency_key": str(uuid4()), "need": "En egen automasjon"},
    )
    assert second.status_code == 201
    actor[0] = users[1]
    assert client.get(root + "/specialist-requests").json()["items"] == []
    change = {"expected_version": 1, "assignee_id": str(users[1]), "status": "assigned"}
    assert (
        client.patch(root + "/specialist-requests/" + referral["id"], json=change).status_code
        == 404
    )
    actor[0] = users[2]
    assert len(client.get(root + "/specialist-requests").json()["items"]) == 2
    assigned = client.patch(root + "/specialist-requests/" + referral["id"], json=change)
    assert assigned.status_code == 200, assigned.text
    assert (
        client.patch(root + "/specialist-requests/" + referral["id"], json=change).status_code
        == 409
    )
    actor[0] = users[1]
    rows = client.get(root + "/specialist-requests").json()["items"]
    assert len(rows) == 1 and rows[0]["can_manage"]
    # A brief is visible, but assignment does not disclose the seller's private queue.
    assert client.get(root + f"/customers/{lead}").status_code == 404
    assert client.get(f"/api/v1/projects/{projects[1]}/specialist-requests").status_code == 403
    done = {
        "expected_version": 2,
        "assignee_id": str(users[1]),
        "status": "done",
        "resolution": "Avklart behov, selger følger opp.",
    }
    assert (
        client.patch(
            root + "/specialist-requests/" + referral["id"],
            json={**done, "assignee_id": str(users[0])},
        ).status_code
        == 403
    )
    assert (
        client.patch(root + "/specialist-requests/" + referral["id"], json=done).status_code == 200
    )
    actor[0] = users[0]
    items = client.get(root + "/specialist-requests?status=all").json()["items"]
    assert len(items) == 2 and any(r["resolution"] == done["resolution"] for r in items)
    with Session(engine) as db:
        assert db.get(Lead, lead).call_list_id == queue


def test_timing_date_blocks_manual_and_queue_calls_until_due(workspace):
    client, _, (engine, _, _, projects, lead), _, queue = workspace
    root = f"/api/v1/projects/{projects[0]}"
    call = client.post(root + f"/leads/{lead}/call-authorization").json()
    future = now() + timedelta(days=180)
    body = {
        "outcome": "declined",
        "decline_reason": "timing",
        "callback_at": future.isoformat(),
        "note": "Aktuelt om seks måneder",
    }
    assert client.patch(root + f"/calls/{call['id']}", json=body).status_code == 200
    assert client.patch(root + f"/calls/{call['id']}", json=body).status_code == 200
    assert client.post(root + f"/call-lists/{queue}/next").json()["lead"] is None
    assert client.post(root + f"/leads/{lead}/call-authorization").status_code == 409
    assert client.get(root + "/customers?decline_reason=timing").json()["items"][0]["id"] == str(
        lead
    )
    assert client.get(root + "/customers?decline_reason=price").json()["items"] == []
    with Session(engine) as db, db.begin():
        row = db.get(Lead, lead)
        row.callback_at = now() - timedelta(seconds=1)
        assert row.last_decline_reason == "timing"
        assert db.get(Call, call["id"]).outcome == "declined"
    assert client.post(root + f"/call-lists/{queue}/next").json()["lead"]["id"] == str(lead)


def test_undated_timing_goes_behind_fresh_leads(workspace):
    client, _, (engine, _, partners, projects, lead), _, queue = workspace
    with Session(engine) as db, db.begin():
        other = Lead(
            project_id=projects[0],
            partner_id=partners[0],
            company="Fresh",
            phone="+4799999998",
            call_list_id=queue,
        )
        db.add(other)
        db.flush()
        other_id = other.id
        db.get(Lead, lead).priority = 100
    root = f"/api/v1/projects/{projects[0]}"
    call = client.post(root + f"/leads/{lead}/call-authorization").json()
    assert (
        client.patch(
            root + f"/calls/{call['id']}", json={"outcome": "declined", "decline_reason": "timing"}
        ).status_code
        == 200
    )
    assert client.post(root + f"/call-lists/{queue}/next").json()["lead"]["id"] == str(other_id)


@pytest.mark.parametrize(
    "reason", ["price", "no_need", "existing_supplier", "other", "do_not_contact"]
)
def test_other_rejections_stay_out_of_queue_and_contact_request_is_reviewed(workspace, reason):
    client, _, (engine, _, _, projects, lead), _, queue = workspace
    root = f"/api/v1/projects/{projects[0]}"
    call = client.post(root + f"/leads/{lead}/call-authorization").json()
    assert (
        client.patch(
            root + f"/calls/{call['id']}",
            json={
                "outcome": "declined",
                "decline_reason": reason,
                "note": "Kundens egen begrunnelse",
            },
        ).status_code
        == 200
    )
    assert client.post(root + f"/call-lists/{queue}/next").json()["lead"] is None
    with Session(engine) as db:
        row = db.get(Lead, lead)
        assert row.last_decline_reason == reason
        if reason == "do_not_contact":
            assert row.blocked
            assert (
                db.scalar(select(QualityFlag).where(QualityFlag.call_id == call["id"])) is not None
            )
