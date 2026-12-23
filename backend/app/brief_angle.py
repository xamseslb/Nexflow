"""Optional topic and automation ranking. Only categorical inputs reach providers."""

from collections import deque
from threading import Lock
from time import monotonic
from typing import Literal, get_args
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


Opportunity = Literal["phone", "schedule", "mail", "service", "follow"]


class AutomationSignals(Input):
    sector: Literal["workshop", "appointments", "restaurant", "projects", "retail", "other"]
    website: Literal["found", "missing", "unknown"]
    form: StrictBool | None
    booking: StrictBool | None
    channel: Literal["phone", "online", "mixed", "none", "mobile"] | None
    stage: Literal["first", "after"]
    priority: Opportunity | None
    answer: Opportunity | None
    frequency: Literal["daily", "weekly", "rare"] | None


AUTOMATION_PROMPT = (
    "Choose one automation opportunity and one diagnostic question for a B2B phone call. "
    "Return exactly two lower-case words separated by one space. "
    "First word: phone (missed calls), schedule (appointments), mail (email drafts), "
    "service (recurring questions with human handoff), follow (follow-up reminders). "
    "If answer is set, always use that opportunity. Otherwise prefer the stated priority "
    "and use sector, channel, booking and form as hints only. Null is unknown. "
    "Second word: process (understand current workflow), impact (cost in time or delays), "
    "tools (existing systems), human (what needs human approval). "
    "First contact or rare issue: establish impact or process before discussing tools. "
    "After website review, explore what is still manual. Never include an explanation."
)


def openai_topic(config: Settings, payload: str, instructions: str) -> str:
    response = httpx.post(
        "https://api.openai.com/v1/responses",
        headers={"Authorization": "Bearer " + config.openai_api_key.get_secret_value()},
        json={
            "model": config.brief_model,
            "instructions": instructions,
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


def claude_topic(config: Settings, payload: str, instructions: str) -> str:
    response = httpx.post(
        "https://api.anthropic.com/v1/messages",
        headers={
            "x-api-key": config.anthropic_api_key.get_secret_value(),
            "anthropic-version": "2023-06-01",
        },
        json={
            "model": config.brief_model,
            "system": instructions,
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


def _rank(config: Settings, project_id: UUID, payload: str, instructions: str) -> str | None:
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
        return adapter(config, payload, instructions)
    except (httpx.HTTPError, KeyError, TypeError, ValueError, AttributeError):
        return None


def rank_topic(config: Settings, project_id: UUID, signals: Signals):
    topic = _rank(config, project_id, signals.model_dump_json(), INSTRUCTIONS)
    if topic in TOPICS:
        return {"provider": config.brief_provider, "topic": topic}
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


@router.post("/projects/{project_id}/leads/{lead_id}/automation-advice")
def automation_advice(project_id: UUID, lead_id: UUID, body: AutomationSignals, db=Db):
    # Bookers can use this guide without gaining access to the separate sales brief.
    project = project_access(db, project_id, OPERATORS)
    lead = lead_for(db, project_id, lead_id)
    if (
        not project.active
        or lead.kind != "b2b"
        or lead.blocked
        or lead.review_required
        or lead.status == "declined"
        or lead.last_decline_reason == "do_not_contact"
    ):
        raise HTTPException(403, "Automatiseringsråd er ikke tilgjengelig")
    config = settings()
    if config.automation_ai_enabled:
        answer = _rank(config, project_id, body.model_dump_json(), AUTOMATION_PROMPT)
        if answer:
            opportunity, _, focus = answer.partition(" ")
            if (
                opportunity in get_args(Opportunity)
                and (body.answer is None or body.answer == opportunity)
                and focus in ("process", "impact", "tools", "human")
            ):
                return {
                    "provider": config.brief_provider,
                    "opportunity": opportunity,
                    "focus": focus,
                }
    raise HTTPException(503, "Bruk lokal veiledning")
