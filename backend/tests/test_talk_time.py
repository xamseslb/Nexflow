"""Only explicit manual measurements count; missing measurements remain unknown."""

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from db_helpers import as_user
from app.db import session
from app.main import app
from app.schemas import CallResult


@pytest.mark.parametrize("seconds", [-1, 28801, 1.5, True, "60"])
def test_talk_time_rejects_invalid_measurements(seconds):
    with pytest.raises(ValidationError):
        CallResult(outcome="answered", talk_seconds=seconds)


def test_missing_talk_time_is_not_zero_and_no_answer_cannot_have_positive_time():
    assert CallResult(outcome="answered").talk_seconds is None
    assert CallResult(outcome="answered", talk_seconds=0).talk_seconds == 0
    assert CallResult(outcome="answered", talk_seconds=28800).talk_seconds == 28800
    assert CallResult(outcome="no_answer", talk_seconds=0).talk_seconds == 0
    with pytest.raises(ValidationError):
        CallResult(outcome="no_answer", talk_seconds=1)


@pytest.mark.postgres
def test_measured_time_roundtrip_retry_and_personal_statistics(tenant_data):
    engine, users, _, projects, lead = tenant_data
    actor = users[0]

    def scoped_session():
        with as_user(engine, actor) as db:
            yield db

    app.dependency_overrides[session] = scoped_session
    try:
        client = TestClient(app)
        root = f"/api/v1/projects/{projects[0]}"
        for duration in (None, 0, 125):
            call = client.post(f"{root}/leads/{lead}/call-authorization")
            assert call.status_code == 201, call.text
            path = f"{root}/calls/{call.json()['id']}"
            body = {"outcome": "answered", "talk_seconds": duration}
            assert client.patch(path, json=body).is_success
            assert client.patch(path, json=body).is_success
            assert client.patch(path, json={**body, "talk_seconds": 126}).status_code == 409
        history = client.get(f"{root}/leads/{lead}/call-history").json()
        assert [row["talk_seconds"] for row in history] == [125, 0, None]
        stats = client.get(f"{root}/activity-statistics").json()
        assert stats["totals"]["calls"] == 3
        assert stats["totals"]["talk_seconds"] == 125
        assert stats["totals"]["measured_calls"] == 2
        assert sum(row["talk_seconds"] or 0 for row in stats["hours"]) == 125
        assert sum(row["talk_seconds"] or 0 for row in stats["days"]) == 125
        assert any(row["talk_seconds"] is None for row in stats["hours"])
        actor = users[1]
        stats = client.get(f"{root}/activity-statistics").json()
        assert stats["totals"]["talk_seconds"] is None
        assert stats["totals"]["measured_calls"] == 0
    finally:
        app.dependency_overrides.pop(session)
