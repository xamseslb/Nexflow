# Personlig/teamstatistikk og kalender fra registrerte samtaler, møter og oppgaver.
# En kalenderhendelse er en visning av kildedata, ikke en separat lagret booking.

"""Personal activity and a unified calendar, using recorded CRM events only.

These endpoints deliberately do not infer talk time from a call authorization.
The interval between authorization and saving an outcome is not a phone call.
All queries retain the request's RLS identity, including manager comparisons.
"""

from datetime import date, timedelta
from typing import Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Query
from sqlalchemy import or_, select, text
from sqlalchemy.orm import Session

from .commerce_models import Order
from .models import Call, FollowUp, Lead, Meeting
from .project_access import MANAGERS, OPERATORS, Db, now, project_access
from .reporting import report_window

router = APIRouter(prefix="/api/v1/projects/{project_id}")
OSLO = ZoneInfo("Europe/Oslo")


def activity_window(start: date | None, end: date | None):
    """Inclusive local dates become an exclusive UTC upper bound, also on DST days."""
    last = end or now().astimezone(OSLO).date()
    first = start or last.replace(day=1)
    lower, upper = report_window(first, last, "Europe/Oslo")
    return first, last, lower, upper


def metric_row(user_id, name="Deg"):
    return {
        "user_id": str(user_id),
        "name": name,
        "calls": 0,
        "answered": 0,
        "sales": 0,
        "revenue_ore": 0,
        "orders": 0,
        "confirmed_orders": 0,
        "answer_rate": None,
        "sales_per_answer": None,
        "talk_seconds": None,
        "measured_calls": 0,
        "work_seconds": None,
    }


def finalize_metrics(row):
    """Ratios are undefined without a denominator; zero is not a missing value."""
    row["answer_rate"] = round(row["answered"] * 100 / row["calls"], 1) if row["calls"] else None
    row["sales_per_answer"] = (
        round(row["sales"] * 100 / row["answered"], 1) if row["answered"] else None
    )
    return row


@router.get("/activity-statistics")
def activity_statistics(
    project_id: UUID,
    start: date | None = None,
    end: date | None = None,
    scope: Literal["mine", "team"] = "mine",
    db: Session = Db,
):
    project_access(db, project_id, MANAGERS if scope == "team" else OPERATORS)
    first, last, lower, upper = activity_window(start, end)
    uid = db.info["user_id"]
    params = {"project": project_id, "start": lower, "end": upper, "user": uid}
    members = {str(uid): metric_row(uid)}
    if scope == "team":
        members = {
            str(row["id"]): metric_row(row["id"], row["name"])
            for row in db.execute(
                text("SELECT id, name FROM hub_private.team_directory(:project)"), params
            ).mappings()
        }

    # Totals come from complete SQL aggregates, never the capped customer lists.
    for table, owner, timestamp, expressions in (
        (
            "calls",
            "user_id",
            "completed_at",
            "count(*) AS calls, count(*) FILTER (WHERE outcome IN "
            "('answered','callback','meeting','sale','declined')) AS answered, "
            "sum(talk_seconds) AS talk_seconds, count(talk_seconds) AS measured_calls",
        ),
        ("sales", "seller_id", "created_at", "count(*) AS sales, sum(amount_ore) AS revenue_ore"),
        (
            "orders",
            "seller_id",
            "created_at",
            "count(*) AS orders, count(*) FILTER (WHERE status IN "
            "('customer_confirmed','completed')) AS confirmed_orders",
        ),
    ):
        personal = f" AND {owner} = :user" if scope == "mine" else ""
        currency = " AND currency = 'NOK'" if table == "sales" else ""
        rows = db.execute(
            text(
                f"SELECT {owner} AS user_id, {expressions} FROM hub.{table} "
                f"WHERE project_id = :project AND {timestamp} >= :start AND {timestamp} < :end"
                f"{personal}{currency} GROUP BY {owner}"
            ),
            params,
        ).mappings()
        for result in rows:
            key = str(result["user_id"])
            row = members.setdefault(key, metric_row(key, "Tidligere medarbeider"))
            for metric, value in result.items():
                if metric != "user_id":
                    row[metric] = (
                        None if metric == "talk_seconds" and value is None else int(value or 0)
                    )

    personal = " AND user_id = :user" if scope == "mine" else ""
    days = {first + timedelta(days=i): 0 for i in range((last - first).days + 1)}
    hours = [0] * 24
    day_talk = {day: None for day in days}
    hour_talk = [None] * 24
    for row in db.execute(
        text(
            "SELECT (completed_at AT TIME ZONE 'Europe/Oslo')::date AS day, "
            "extract(hour FROM completed_at AT TIME ZONE 'Europe/Oslo')::integer AS hour, "
            "count(*) AS calls, sum(talk_seconds) AS talk_seconds FROM hub.calls WHERE project_id = :project "
            f"AND completed_at >= :start AND completed_at < :end{personal} GROUP BY 1, 2"
        ),
        params,
    ).mappings():
        days[row["day"]] += int(row["calls"])
        hours[row["hour"]] += int(row["calls"])
        if row["talk_seconds"] is not None:
            day_talk[row["day"]] = (day_talk[row["day"]] or 0) + int(row["talk_seconds"])
            hour_talk[row["hour"]] = (hour_talk[row["hour"]] or 0) + int(row["talk_seconds"])

    declines = (
        db.execute(
            text(
                "SELECT coalesce(decline_reason, 'unspecified') AS reason, count(*) AS count "
                "FROM hub.calls WHERE project_id = :project AND outcome = 'declined' "
                f"AND completed_at >= :start AND completed_at < :end{personal} GROUP BY 1"
            ),
            params,
        )
        .mappings()
        .all()
    )

    total = metric_row(uid, "Prosjektet" if scope == "team" else "Deg")
    for row in members.values():
        for key in (
            "calls",
            "answered",
            "sales",
            "revenue_ore",
            "orders",
            "confirmed_orders",
            "measured_calls",
        ):
            total[key] += row[key]
        if row["talk_seconds"] is not None:
            total["talk_seconds"] = (total["talk_seconds"] or 0) + row["talk_seconds"]
        finalize_metrics(row)
    leaderboard = sorted(
        members.values(), key=lambda row: (-row["sales"], -row["calls"], row["name"])
    )
    return {
        "period": {"start": first, "end": last, "timezone": "Europe/Oslo"},
        "scope": scope,
        "generated_at": now(),
        "totals": finalize_metrics(total),
        "leaderboard": leaderboard,
        "days": [
            {"date": day, "calls": count, "talk_seconds": day_talk[day]}
            for day, count in days.items()
        ],
        "hours": [
            {"hour": hour, "calls": count, "talk_seconds": hour_talk[hour]}
            for hour, count in enumerate(hours)
        ],
        "decline_reasons": [dict(row) for row in declines],
        "active_days": sum(count > 0 for count in days.values()),
        "telephony_connected": False,
        "definitions": {
            "calls": "Lagrede samtaleutfall i valgt periode. Uavsluttede autorisasjoner teller ikke.",
            "answered": "Alle lagrede utfall unntatt «Ikke svar».",
            "sales": "Registrerte salg i perioden; kundebekreftede ordre telles separat.",
            "sales_per_answer": "Registrerte salg delt på besvarte utfall i samme periode, ikke en kundekohort.",
            "orders": "Ordre opprettet i perioden, med statusen de har nå.",
            "talk_seconds": "Manuelt målt samtaletid fra selgerens start/stopp-timer. Fordelt etter tidspunktet utfallet ble lagret. Samtaler uten måling er ikke tatt med.",
        },
    }


@router.get("/calendar")
def activity_calendar(
    project_id: UUID,
    start: date,
    end: date,
    scope: Literal["mine", "team"] = "mine",
    limit: int = Query(default=1000, ge=1, le=2000),
    db: Session = Db,
):
    project_access(db, project_id, MANAGERS if scope == "team" else OPERATORS)
    _, _, lower, upper = activity_window(start, end)
    uid = db.info["user_id"]
    items = []
    truncated = False

    # A callback exists once on the lead. Historical calls must not duplicate it.
    # The latest recorded callback identifies its owner while RLS still filters the lead.
    callback_owner = (
        select(Call.user_id)
        .where(
            Call.lead_id == Lead.id,
            Call.project_id == project_id,
            Call.outcome == "callback",
            Call.callback_at == Lead.callback_at,
            Call.completed_at.is_not(None),
        )
        .order_by(Call.completed_at.desc(), Call.id.desc())
        .limit(1)
        .correlate(Lead)
        .scalar_subquery()
    )
    callbacks = select(Lead).where(
        Lead.project_id == project_id,
        Lead.status == "callback",
        Lead.callback_at >= lower,
        Lead.callback_at < upper,
    )
    if scope == "mine":
        callbacks = callbacks.where(callback_owner == uid)
    rows = list(db.scalars(callbacks.order_by(Lead.callback_at, Lead.id).limit(limit + 1)))
    truncated |= len(rows) > limit
    for lead in rows[:limit]:
        items.append(
            {
                "id": f"callback:{lead.id}",
                "kind": "callback",
                "lead_id": lead.id,
                "customer": lead.company or lead.contact,
                "title": "Ring tilbake",
                "starts_at": lead.callback_at,
                "ends_at": lead.callback_at + timedelta(minutes=15),
                "status": "open",
                "note": "",
                "can_complete": False,
            }
        )

    # A closer may see a meeting without broader lead access. The outer join
    # preserves that appointment without leaking the hidden customer's details.
    appointments = (
        select(Meeting, Lead.company)
        .outerjoin(Lead, (Lead.id == Meeting.lead_id) & (Lead.project_id == Meeting.project_id))
        .where(Meeting.project_id == project_id, Meeting.starts_at < upper, Meeting.ends_at > lower)
    )
    if scope == "mine":
        appointments = appointments.where(or_(Meeting.closer_id == uid, Meeting.booker_id == uid))
    rows = list(db.execute(appointments.order_by(Meeting.starts_at, Meeting.id).limit(limit + 1)))
    truncated |= len(rows) > limit
    for meeting, customer in rows[:limit]:
        items.append(
            {
                "id": f"meeting:{meeting.id}",
                "kind": "meeting",
                "lead_id": meeting.lead_id if customer is not None else None,
                "customer": customer or "Møte",
                "title": "Kundemøte",
                "starts_at": meeting.starts_at,
                "ends_at": meeting.ends_at,
                "status": meeting.outcome,
                "note": "",
                "can_complete": False,
            }
        )

    tasks = (
        select(FollowUp, Lead.company)
        .join(Lead, (Lead.id == FollowUp.lead_id) & (Lead.project_id == FollowUp.project_id))
        .where(
            FollowUp.project_id == project_id,
            FollowUp.due_at >= lower,
            FollowUp.due_at < upper,
            FollowUp.status != "cancelled",
        )
    )
    if scope == "mine":
        tasks = tasks.where(FollowUp.assignee_id == uid)
    rows = list(db.execute(tasks.order_by(FollowUp.due_at, FollowUp.id).limit(limit + 1)))
    truncated |= len(rows) > limit
    for task, customer in rows[:limit]:
        items.append(
            {
                "id": f"task:{task.id}",
                "kind": "task",
                "lead_id": task.lead_id,
                "customer": customer,
                "title": task.title,
                "starts_at": task.due_at,
                "ends_at": task.due_at + timedelta(minutes=15),
                "status": task.status,
                "note": task.note,
                "can_complete": task.status == "open",
            }
        )
    # A due date belongs to the order, not a second follow-up record. Keeping it
    # here means rescheduling or closing an order changes the calendar immediately.
    orders = (
        select(Order, Lead.company)
        .join(Lead, (Lead.id == Order.lead_id) & (Lead.project_id == Order.project_id))
        .where(
            Order.project_id == project_id,
            Order.due_at >= lower,
            Order.due_at < upper,
            Order.status.not_in(("completed", "cancelled")),
        )
    )
    if scope == "mine":
        orders = orders.where(Order.seller_id == uid)
    rows = list(db.execute(orders.order_by(Order.due_at, Order.id).limit(limit + 1)))
    truncated |= len(rows) > limit
    for order, customer in rows[:limit]:
        items.append(
            {
                "id": f"order:{order.id}",
                "order_id": order.id,
                "kind": "order",
                "lead_id": order.lead_id,
                "customer": customer,
                "title": f"Følg opp ordre N-{str(order.id)[:8].upper()}",
                "starts_at": order.due_at,
                "ends_at": order.due_at + timedelta(minutes=15),
                "status": order.status,
                "note": order.note,
                "can_complete": False,
            }
        )
    items.sort(key=lambda item: (item["starts_at"], item["id"]))
    return {
        "items": items[:limit],
        "truncated": truncated or len(items) > limit,
        "timezone": "Europe/Oslo",
        "scope": scope,
    }
