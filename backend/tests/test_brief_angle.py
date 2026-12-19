import json
from collections import deque
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app import brief_angle as brief
from app.config import Settings
from app.main import app

project = uuid4()
signals = brief.Signals(
    sector="projects",
    website="found",
    mobile_issue=False,
    contact_above_fold=False,
    form=None,
    booking=False,
    peer_advantage="form",
)


def config(**kwargs):
    return Settings(
        _env_file=None,
        brief_project=str(project),
        brief_model="example",
        openai_api_key="mock",
        anthropic_api_key="mock",
        **kwargs,
    )


def test_brief_auth_and_only_structured_inputs():
    response = TestClient(app).post(
        f"/api/v1/projects/{project}/leads/{uuid4()}/brief-angle", json=signals.model_dump()
    )
    assert response.status_code == 401
    for extra in [{"name": "Customer"}, {"sector": "Call +4712345678"}, {"form": "yes"}]:
        with pytest.raises(ValidationError):
            brief.Signals(**{**signals.model_dump(), **extra})


def test_default_is_local_and_cannot_send(monkeypatch):
    monkeypatch.setattr(httpx, "post", lambda *a, **k: pytest.fail("unexpected external request"))
    assert (
        brief.rank_topic(config(brief_hourly_limit=1, brief_provider="local"), project, signals)
        is None
    )
    assert (
        brief.rank_topic(config(brief_hourly_limit=0, brief_provider="claude"), project, signals)
        is None
    )
    assert (
        brief.rank_topic(config(brief_hourly_limit=1, brief_provider="openai"), uuid4(), signals)
        is None
    )


@pytest.mark.parametrize("provider", ["openai", "claude"])
def test_bounded_provider_choice(monkeypatch, provider):
    calls = []
    monkeypatch.setattr(brief, "_recent", deque())

    def post(url, **options):
        calls.append(url)
        body = options["json"]
        if len(calls) == 3:
            raise httpx.ReadTimeout("timeout")
        answer = "booking" if len(calls) == 1 else "unsupported claims"
        if provider == "openai":
            assert url == "https://api.openai.com/v1/responses"
            assert body["store"] is False
            fields = body["input"]
            result = {
                "status": "completed",
                "output": [
                    {"type": "message", "content": [{"type": "output_text", "text": answer}]}
                ],
            }
        else:
            assert url == "https://api.anthropic.com/v1/messages"
            fields = body["messages"][0]["content"]
            result = {"stop_reason": "end_turn", "content": [{"type": "text", "text": answer}]}
        assert json.loads(fields) == signals.model_dump()
        return httpx.Response(200, json=result, request=httpx.Request("POST", url))

    monkeypatch.setattr(httpx, "post", post)
    settings = config(brief_provider=provider, brief_hourly_limit=3)
    assert brief.rank_topic(settings, project, signals) == {
        "provider": provider,
        "topic": "booking",
    }
    for _ in range(3):
        assert brief.rank_topic(settings, project, signals) is None
    assert len(calls) == 3


def test_blocked_lead_cannot_invoke_provider(monkeypatch):
    from types import SimpleNamespace
    from fastapi import HTTPException

    monkeypatch.setattr(brief, "project_access", lambda *a: SimpleNamespace(active=True))
    monkeypatch.setattr(brief, "lead_for", lambda *a: SimpleNamespace(kind="b2b", blocked=True))
    monkeypatch.setattr(brief, "rank_topic", lambda *a: pytest.fail("must stop before ranking"))
    with pytest.raises(HTTPException) as exc:
        brief.brief_angle(project, uuid4(), signals, object())
    assert exc.value.status_code == 403
