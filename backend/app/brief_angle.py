"""Optional pre-call topic ranking. No free text crosses the provider boundary."""

from collections import deque
from threading import Lock
from time import monotonic
from typing import Literal
from uuid import UUID

import httpx
from fastapi import APIRouter, HTTPException
from pydantic import StrictBool

from .config import Settings, settings
from .project_access import Db, OPERATORS, lead_for, project_access
from .schemas import Input

router = APIRouter(prefix="/api/v1")
TOPICS = ("mobile", "contact", "discovery", "booking")
INSTRUCTIONS = (
    "Choose the single most useful conversation topic for a B2B web services call. "
    "Consider sector and verified mobile, form or booking signals. Null is unknown. "
    "Missing means no registered website, not proof of absence. "
    "Reply only with one of: mobile, contact, discovery, booking."
)


class Signals(Input):
    sector: Literal["workshop", "appointments", "restaurant", "projects", "retail", "other"]
    website: Literal["found", "missing", "unknown"]
    mobile_issue: StrictBool | None
    contact_above_fold: StrictBool | None
    form: StrictBool | None
    booking: StrictBool | None
    peer_advantage: Literal["contact", "form", "booking", "unknown"]


def openai_topic(config: Settings, payload: str) -> str:
    response = httpx.post(
        "https://api.openai.com/v1/responses",
        headers={"Authorization": "Bearer " + config.openai_api_key.get_secret_value()},
        json={
            "model": config.brief_model,
            "instructions": INSTRUCTIONS,
            "input": payload,
            "store": False,
            "max_output_tokens": 128,
        },
        timeout=6,
    )
    response.raise_for_status()
    result = response.json()
    if result["status"] != "completed":
        raise ValueError
    texts = [
        part["text"]
        for item in result["output"]
        if item["type"] == "message"
        for part in item["content"]
        if part["type"] == "output_text"
    ]
    (text,) = texts
    return text.strip()


def claude_topic(config: Settings, payload: str) -> str:
    response = httpx.post(
        "https://api.anthropic.com/v1/messages",
        headers={
            "x-api-key": config.anthropic_api_key.get_secret_value(),
            "anthropic-version": "2023-06-01",
        },
        json={
            "model": config.brief_model,
            "system": INSTRUCTIONS,
            "messages": [{"role": "user", "content": payload}],
            "max_tokens": 128,
        },
        timeout=6,
    )
    response.raise_for_status()
    result = response.json()
    if result["stop_reason"] != "end_turn":
        raise ValueError
    (part,) = result["content"]
    if part["type"] != "text":
        raise ValueError
    return part["text"].strip()


# A deployment must explicitly allow one project and a positive hourly quota.
# Per-process protection only. Set provider budget controls before enabling.
_recent: deque[float] = deque()
_lock = Lock()


def rank_topic(config: Settings, project_id: UUID, signals: Signals):
    provider = config.brief_provider
    if (
        config.brief_project != str(project_id)
        or not config.brief_model.strip()
        or config.brief_hourly_limit <= 0
        or provider not in ("openai", "claude")
        or not (config.openai_api_key if provider == "openai" else config.anthropic_api_key)
    ):
        return None
    with _lock:
        now = monotonic()
        while _recent and _recent[0] <= now - 3600:
            _recent.popleft()
        if len(_recent) >= config.brief_hourly_limit:
            return None
        _recent.append(now)
    adapter = openai_topic if provider == "openai" else claude_topic
    try:
        topic = adapter(config, signals.model_dump_json())
    except (httpx.HTTPError, KeyError, TypeError, ValueError, AttributeError):
        return None
    if topic in TOPICS:
        return {"provider": provider, "topic": topic}
    return None


@router.post("/projects/{project_id}/leads/{lead_id}/brief-angle")
def brief_angle(project_id: UUID, lead_id: UUID, body: Signals, db=Db):
    project = project_access(db, project_id, OPERATORS - {"booker"})
    lead = lead_for(db, project_id, lead_id)
    if (
        not project.active
        or lead.kind != "b2b"
        or lead.blocked
        or lead.review_required
        or lead.last_decline_reason == "do_not_contact"
    ):
        raise HTTPException(403, "Samtaleforslag er ikke tilgjengelig")
    result = rank_topic(settings(), project_id, body)
    if not result:
        raise HTTPException(503, "Bruk lokal analyse")
    return result
