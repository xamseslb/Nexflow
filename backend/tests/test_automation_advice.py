import json
from collections import deque
from types import SimpleNamespace
from uuid import uuid4

import httpx
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app import brief_angle as brief
from app.config import Settings
from app.main import app

project = uuid4()
lead = uuid4()
signals = brief.AutomationSignals(
    sector="projects",
    website="found",
    form=True,
    booking=None,
    channel="online",
    priority="follow",
    stage="after",
    answer="mail",
    frequency="daily",
)


def test_anonymous_and_free_text_requests_are_rejected():
    response = TestClient(app).post(
        f"/api/v1/projects/{project}/leads/{lead}/automation-advice",
        json=signals.model_dump(),
    )
    assert response.status_code == 401
    for field, value in [
        ("company", "Test"),
        ("channel", "12345678"),
        ("answer", "customer email"),
        ("priority", "note"),
        ("frequency", "notes"),
        ("form", "false"),
    ]:
        with pytest.raises(ValidationError):
            brief.AutomationSignals(**{**signals.model_dump(), field: value})


@pytest.fixture
def setup(monkeypatch):
    config = Settings(
        _env_file=None,
        brief_provider="openai",
        brief_model="test-model",
        brief_hourly_limit=5,
        brief_project=str(project),
        automation_ai_enabled=True,
        openai_api_key="mock",
        anthropic_api_key="mock",
    )
    customer = SimpleNamespace(
        kind="b2b", blocked=False, review_required=False, status="new", last_decline_reason=None
    )
    workspace = SimpleNamespace(active=True)
    monkeypatch.setattr(brief, "settings", lambda: config)
    monkeypatch.setattr(brief, "_recent", deque())
    monkeypatch.setattr(brief, "project_access", lambda *a: workspace)
    monkeypatch.setattr(brief, "lead_for", lambda *a: customer)
    monkeypatch.setattr(httpx, "post", lambda *a, **k: pytest.fail("unexpected provider request"))
    return config, customer, workspace


def test_opt_in_and_customer_restrictions(setup):
    config, customer, workspace = setup
    for obj, field, value, code in [
        (config, "automation_ai_enabled", False, 503),
        (config, "brief_project", str(uuid4()), 503),
        (config, "brief_provider", "local", 503),
        (config, "brief_hourly_limit", 0, 503),
        (workspace, "active", False, 403),
        (customer, "kind", "b2c", 403),
        (customer, "blocked", True, 403),
        (customer, "review_required", True, 403),
        (customer, "status", "declined", 403),
        (customer, "last_decline_reason", "do_not_contact", 403),
    ]:
        original = getattr(obj, field)
        setattr(obj, field, value)
        with pytest.raises(HTTPException) as error:
            brief.automation_advice(project, lead, signals, object())
        assert error.value.status_code == code
        setattr(obj, field, original)


@pytest.mark.parametrize("provider", ["openai", "claude"])
def test_rank_only_allowed_choices_and_share_quota(setup, monkeypatch, provider):
    config, _, _ = setup
    config.brief_provider = provider
    outputs = iter(["mail human", "phone impact", "mail fake", "mail tools + claims", None])
    calls = []

    def post(url, **kwargs):
        calls.append(url)
        body = kwargs["json"]
        text = next(outputs)
        if text is None:
            raise httpx.ReadTimeout("mock")
        if provider == "openai":
            assert body["store"] is False
            assert body["instructions"] == brief.AUTOMATION_PROMPT
            payload = body["input"]
            result = {
                "status": "completed",
                "output": [{"type": "message", "content": [{"type": "output_text", "text": text}]}],
            }
        else:
            assert body["system"] == brief.AUTOMATION_PROMPT
            payload = body["messages"][0]["content"]
            result = {"stop_reason": "end_turn", "content": [{"type": "text", "text": text}]}
        assert json.loads(payload) == signals.model_dump()
        return httpx.Response(200, json=result, request=httpx.Request("POST", url))

    monkeypatch.setattr(httpx, "post", post)
    assert brief.automation_advice(project, lead, signals, object()) == {
        "provider": provider,
        "opportunity": "mail",
        "focus": "human",
    }
    for _ in range(5):
        with pytest.raises(HTTPException) as error:
            brief.automation_advice(project, lead, signals, object())
        assert error.value.status_code == 503
    assert brief._rank(config, project, "{}", brief.INSTRUCTIONS) is None
    assert len(calls) == 5
