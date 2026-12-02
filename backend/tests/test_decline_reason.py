"""Decline reasons survive retries and are aggregated only in the caller's scope."""

import pytest
from fastapi.testclient import TestClient
from db_helpers import as_user
from app.db import session
from app.main import app

pytestmark = pytest.mark.postgres


def test_decline_reason_roundtrip_and_statistics(tenant_data):
    engine, users, _, projects, lead = tenant_data
    actor = users[0]

    def scoped_session():
        with as_user(engine, actor) as db:
            yield db

    app.dependency_overrides[session] = scoped_session
    try:
        client = TestClient(app)
        root = f"/api/v1/projects/{projects[0]}"
        call = client.post(f"{root}/leads/{lead}/call-authorization")
        assert call.status_code == 201, call.text
        path = f"{root}/calls/{call.json()['id']}"
        assert (
            client.patch(path, json={"outcome": "answered", "decline_reason": "price"}).status_code
            == 422
        )
        assert (
            client.patch(
                path, json={"outcome": "declined", "decline_reason": "invented"}
            ).status_code
            == 422
        )
        body = {"outcome": "declined", "decline_reason": "price", "note": "Budsjettet rekker ikke."}
        assert client.patch(path, json=body).is_success
        assert client.patch(path, json=body).is_success
        assert client.patch(path, json={**body, "decline_reason": "timing"}).status_code == 409
        history = client.get(f"{root}/leads/{lead}/call-history").json()
        assert history[0]["decline_reason"] == "price"
        stats = client.get(f"{root}/activity-statistics").json()
        assert stats["decline_reasons"] == [{"reason": "price", "count": 1}]
        actor = users[1]
        stats = client.get(f"{root}/activity-statistics").json()
        assert stats["decline_reasons"] == []
    finally:
        app.dependency_overrides.pop(session)
