"""Open a test transaction with the same role and user identity as an API request."""

import json
from contextlib import contextmanager

from sqlalchemy import text
from sqlalchemy.orm import Session


@contextmanager
def as_user(engine, uid):
    with Session(engine, expire_on_commit=False) as db, db.begin():
        db.execute(text("SET LOCAL ROLE hub_api"))
        db.execute(
            text("SELECT set_config('request.jwt.claims', :claims, true)"),
            {"claims": json.dumps({"sub": str(uid)})},
        )
        db.info["user_id"] = uid
        yield db


def historical_order(engine, uid, project_id, body, confirmed=False):
    """Seed a pre-0018 order as migration-owner, then exercise its preserved API lifecycle.

    This fixture does not weaken the API defaults or disable any database trigger.
    New-order approval/signature gates have dedicated tests in test_order_review.py.
    """
    from app.commerce import order_payload, request_digest, snapshot_items, transition_order
    from app.commerce_models import Order
    from app.commerce_schemas import AgreementCreate, OrderTransition
    from app.models import Project

    with Session(engine, expire_on_commit=False) as db, db.begin():
        project = db.get(Project, project_id)
        if isinstance(body, AgreementCreate):
            items = [
                {
                    "product_id": None,
                    "name": body.description,
                    "sku": "",
                    "kind": "agreement",
                    "quantity": 1,
                    "unit_price_ore": amount,
                    "line_total_ore": amount,
                    "billing_interval": interval,
                    "price_includes_vat": body.price_includes_vat,
                }
                for interval, amount in (
                    ("one_time", body.price_ore),
                    ("monthly", body.monthly_price_ore),
                )
                if amount
            ]
        else:
            items = snapshot_items(db, project_id, body.items)
        row = Order(
            project_id=project_id,
            partner_id=project.partner_id,
            lead_id=body.lead_id,
            seller_id=uid,
            items=items,
            total_ore=sum(i["line_total_ore"] for i in items),
            note=body.note,
            due_at=body.due_at,
            idempotency_key=body.idempotency_key,
            request_digest=request_digest(body),
            review_required=False,
        )
        db.add(row)
        db.flush()
        identifier = row.id
    with as_user(engine, uid) as db:
        result = order_payload(db, db.get(Order, identifier))
        if confirmed:
            for state in ("offered", "customer_confirmed"):
                result = transition_order(
                    project_id,
                    identifier,
                    OrderTransition(
                        version=result["version"], status=state, evidence=body.evidence
                    ),
                    db,
                )
        return result
