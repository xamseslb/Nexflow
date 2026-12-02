"""Calendar and statistics boundaries: personal scope, DST and recorded outcomes."""

from datetime import date, datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import MagicMock
from uuid import uuid4

import pytest
from db_helpers import as_user
from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.activity_insights import (
    activity_calendar,
    activity_statistics,
    activity_window,
    finalize_metrics,
    metric_row,
)
from app.commerce_models import Order
from app.models import Call, FollowUp, Lead, Membership


@pytest.mark.parametrize("day,hours", [(date(2026, 3, 29), 23), (date(2026, 10, 25), 25)])
def test_local_statistics_window_uses_oslo_dst_boundaries(day, hours):
    first, last, lower, upper = activity_window(day, day)
    assert first == last == day
    assert upper - lower == timedelta(hours=hours)


def test_missing_call_denominator_is_not_a_zero_conversion_rate():
    row = metric_row(uuid4())
    row["sales"] = 3
    assert finalize_metrics(row)["sales_per_answer"] is None
    assert row["answer_rate"] is None
    assert row["talk_seconds"] is None
    row["calls"] = 10
    row["answered"] = 0
    assert finalize_metrics(row)["answer_rate"] == 0


@pytest.mark.parametrize("endpoint", [activity_statistics, activity_calendar])
def test_seller_cannot_request_team_details(endpoint):
    db = MagicMock()
    db.info = {"user_id": uuid4()}
    db.get.return_value = SimpleNamespace(active=True, role="seller")
    with pytest.raises(HTTPException) as exc:
        endpoint(uuid4(), start=date(2026, 1, 1), end=date(2026, 1, 2), scope="team", db=db)
    assert exc.value.status_code == 403
    db.execute.assert_not_called()
    db.scalars.assert_not_called()


@pytest.mark.postgres
def test_statistics_count_saved_outcomes_in_local_day_and_keep_personal_scope(tenant_data):
    engine, users, partners, projects, lead_id = tenant_data
    day = date(2026, 3, 29)
    _, _, lower, upper = activity_window(day, day)
    with Session(engine) as db, db.begin():
        for owner, instant, outcome in (
            (users[0], lower - timedelta(seconds=1), "answered"),
            (users[0], lower, "answered"),
            (users[0], upper - timedelta(seconds=1), "no_answer"),
            (users[0], upper, "answered"),
            (users[1], lower + timedelta(hours=3), "answered"),
        ):
            db.add(
                Call(
                    project_id=projects[0],
                    partner_id=partners[0],
                    lead_id=lead_id,
                    user_id=owner,
                    authorization={},
                    outcome=outcome,
                    created_at=instant - timedelta(minutes=1),
                    completed_at=instant,
                )
            )
        db.add(
            Call(
                project_id=projects[0],
                partner_id=partners[0],
                lead_id=lead_id,
                user_id=users[0],
                authorization={},
                created_at=lower + timedelta(hours=1),
            )
        )
    with as_user(engine, users[0]) as db:
        result = activity_statistics(projects[0], day, day, "mine", db)
        assert result["totals"]["calls"] == 2
        assert result["totals"]["answered"] == 1
        assert result["totals"]["answer_rate"] == 50
        assert result["totals"]["talk_seconds"] is None
        assert sum(row["calls"] for row in result["hours"]) == 2
        assert result["active_days"] == 1
        assert len(result["leaderboard"]) == 1
    with as_user(engine, users[2]) as db, pytest.raises(HTTPException):
        activity_statistics(projects[0], day, day, "mine", db)
    with Session(engine) as db, db.begin():
        db.get(Membership, (projects[0], users[1])).role = "leader"
    with as_user(engine, users[1]) as db:
        result = activity_statistics(projects[0], day, day, "team", db)
        assert result["totals"]["calls"] == 3
        assert len(result["leaderboard"]) == 2


@pytest.mark.postgres
def test_calendar_current_callback_is_once_and_tasks_remain_personal(tenant_data):
    engine, users, partners, projects, lead_id = tenant_data
    instant = datetime(2027, 1, 5, 10, tzinfo=timezone.utc)
    with Session(engine) as db, db.begin():
        lead = db.get(Lead, lead_id)
        lead.status, lead.callback_at = "callback", instant
        # Multiple historical callbacks for one lead must not make duplicate events.
        for minutes in (2, 1):
            db.add(
                Call(
                    project_id=projects[0],
                    partner_id=partners[0],
                    lead_id=lead_id,
                    user_id=users[0],
                    authorization={},
                    outcome="callback",
                    callback_at=instant,
                    completed_at=instant - timedelta(days=1, minutes=minutes),
                )
            )
        for owner in users[:2]:
            db.add(
                FollowUp(
                    project_id=projects[0],
                    partner_id=partners[0],
                    lead_id=lead_id,
                    assignee_id=owner,
                    created_by=owner,
                    title="My task",
                    note="Private",
                    due_at=instant,
                    status="open",
                    idempotency_key=uuid4(),
                )
            )
    with as_user(engine, users[0]) as db:
        result = activity_calendar(projects[0], instant.date(), instant.date(), "mine", 1000, db)
        assert [item["kind"] for item in result["items"]].count("callback") == 1
        assert [item["kind"] for item in result["items"]].count("task") == 1
        assert result["truncated"] is False
    with as_user(engine, users[1]) as db:
        result = activity_calendar(projects[0], instant.date(), instant.date(), "mine", 1000, db)
        assert [item["kind"] for item in result["items"]] == ["task"]
    with as_user(engine, users[0]) as db:
        result = activity_calendar(projects[0], instant.date(), instant.date(), "mine", 1, db)
        assert len(result["items"]) == 1
        assert result["truncated"] is True


@pytest.mark.postgres
def test_calendar_order_due_dates_follow_owner_status_and_rescheduling(tenant_data):
    engine, users, partners, projects, lead_id = tenant_data
    instant = datetime(2027, 2, 5, 10, tzinfo=timezone.utc)
    own, other = uuid4(), uuid4()
    with Session(engine) as db, db.begin():
        for identifier, owner, status, due in (
            (own, users[0], "offered", instant),
            (other, users[1], "draft", instant),
            (uuid4(), users[0], "completed", instant),
            (uuid4(), users[0], "cancelled", instant),
            (uuid4(), users[0], "offered", instant + timedelta(days=1)),
        ):
            order = Order(
                id=identifier,
                project_id=projects[0],
                partner_id=partners[0],
                lead_id=lead_id,
                seller_id=owner,
                status="draft",
                review_required=False,  # Historical order fixture predates mandatory review.
                due_at=due,
                items=[{"name": "Fixture item", "line_total_ore": 100}],
                total_ore=100,
                note="Avklar tilbud",
                idempotency_key=uuid4(),
                request_digest="0" * 64,
            )
            db.add(order)
            db.flush()
            # Fixtures follow the same database lifecycle as production orders.
            transitions = [] if status == "draft" else ["offered"]
            if status == "completed":
                transitions += ["customer_confirmed", "completed"]
            elif status == "cancelled":
                transitions += ["cancelled"]
            for next_status in transitions:
                order.status = next_status
                order.version += 1
                db.flush()
    with as_user(engine, users[0]) as db:
        result = activity_calendar(projects[0], instant.date(), instant.date(), "mine", 1000, db)
        assert [item["order_id"] for item in result["items"]] == [own]
        assert result["items"][0]["kind"] == "order"
        assert result["items"][0]["can_complete"] is False
    with as_user(engine, users[1]) as db:
        result = activity_calendar(projects[0], instant.date(), instant.date(), "mine", 1000, db)
        assert [item["order_id"] for item in result["items"]] == [other]
    with Session(engine) as db, db.begin():
        db.get(Membership, (projects[0], users[1])).role = "leader"
    with as_user(engine, users[1]) as db:
        result = activity_calendar(projects[0], instant.date(), instant.date(), "team", 1000, db)
        assert {item["order_id"] for item in result["items"]} == {own, other}
    with Session(engine) as db, db.begin():
        order = db.get(Order, own)
        order.due_at = instant + timedelta(days=2)
        order.version += 1
    with as_user(engine, users[0]) as db:
        result = activity_calendar(projects[0], instant.date(), instant.date(), "mine", 1000, db)
        assert result["items"] == []
        result = activity_calendar(
            projects[0],
            (instant + timedelta(days=2)).date(),
            (instant + timedelta(days=2)).date(),
            "mine",
            1000,
            db,
        )
        assert [item["order_id"] for item in result["items"]] == [own]
