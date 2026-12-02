"""Manager approval is separate from a verified customer signature, including direct SQL."""

from datetime import datetime, timezone
from uuid import uuid4

import pytest
from fastapi import HTTPException
from sqlalchemy import select, func
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from app.commerce import (
    create_agreement,
    review_order,
    transition_order,
    order_detail,
    update_order,
)
from app.commerce_models import Order, OrderMessage
from app.commerce_schemas import AgreementCreate, OrderTransition, OrderPatch
from app.models import Lead, Membership, Product
from db_helpers import as_user

pytestmark = pytest.mark.postgres


def test_new_agreement_requires_leader_and_cannot_fake_customer_signature(tenant_data):
    engine, users, partners, projects, lead = tenant_data
    seller, leader, outsider = users
    project = projects[0]
    with Session(engine) as db, db.begin():
        db.get(Membership, (project, leader)).role = "leader"
    body = AgreementCreate(
        lead_id=lead,
        description="Nettside",
        price_ore=100000,
        price_includes_vat=False,
        evidence="Samtalenotat – kunden ønsker avtale",
        idempotency_key=uuid4(),
    )
    with as_user(engine, seller) as db:
        order = create_agreement(project, body, db)
        assert order["status"] == "draft" and order["signing_status"] == "not_connected"
        assert order["can_review"] is False
        assert db.get(Lead, lead).status == "new"
    review = OrderTransition(
        version=1, status="draft", evidence="Tjenester, pris og samtalenotat gjennomgått"
    )
    with as_user(engine, seller) as db, pytest.raises(HTTPException) as error:
        review_order(project, order["id"], review, db)
    assert error.value.status_code == 403
    with as_user(engine, seller) as db, pytest.raises(HTTPException) as error:
        transition_order(project, order["id"], review.model_copy(update={"status": "offered"}), db)
    assert error.value.status_code == 409
    with pytest.raises(DBAPIError), as_user(engine, seller) as db:
        row = db.get(Order, order["id"])
        row.reviewed_by, row.reviewed_at, row.review_note = (
            seller,
            datetime.now(timezone.utc),
            "Pretend approval",
        )
        row.version += 1
        db.flush()
    with as_user(engine, leader) as db:
        approved = review_order(project, order["id"], review, db)
        assert approved["reviewed_by"] == leader and approved["confirmed_at"] is None
        assert db.get(Lead, lead).status == "new"
    with pytest.raises(DBAPIError), as_user(engine, leader) as db:
        row = db.get(Order, order["id"])
        row.review_note = None
        row.version += 1
        db.flush()
    with as_user(engine, leader) as db, pytest.raises(HTTPException):
        review_order(project, order["id"], review, db)  # stale review cannot overwrite evidence
    with as_user(engine, seller) as db:
        offered = transition_order(
            project,
            order["id"],
            OrderTransition(version=2, status="offered", evidence="Tilbud dokumentert"),
            db,
        )
        assert offered["status"] == "offered"
    with as_user(engine, leader) as db, pytest.raises(HTTPException) as error:
        transition_order(
            project,
            order["id"],
            OrderTransition(
                version=3, status="customer_confirmed", evidence="Not a BankID callback"
            ),
            db,
        )
    assert error.value.status_code == 409
    with pytest.raises(DBAPIError), as_user(engine, leader) as db:
        row = db.get(Order, order["id"])
        row.status, row.version = "customer_confirmed", 4
        db.flush()
    with as_user(engine, leader) as db:
        assert order_detail(project, order["id"], db)["status"] == "offered"
        assert db.get(Lead, lead).status == "new"
        assert db.scalar(select(func.count()).select_from(OrderMessage)) == 3
    with as_user(engine, outsider) as db, pytest.raises(HTTPException):
        review_order(project, order["id"], review, db)


def test_price_change_requires_fresh_review_and_cannot_remove_gate(tenant_data):
    engine, users, partners, projects, lead = tenant_data
    seller, leader, _ = users
    project, product = projects[0], uuid4()
    with Session(engine) as db, db.begin():
        db.get(Membership, (project, leader)).role = "leader"
        db.add(
            Product(
                id=product,
                project_id=project,
                partner_id=partners[0],
                name="Nettside",
                price_ore=200000,
                hub_bps=2000,
                seller_bps=1000,
            )
        )
    with as_user(engine, seller) as db:
        order = create_agreement(
            project,
            AgreementCreate(
                lead_id=lead,
                description="Nettside",
                price_ore=100000,
                price_includes_vat=False,
                evidence="Samtalenotat",
                idempotency_key=uuid4(),
            ),
            db,
        )
    with as_user(engine, leader) as db:
        review_order(
            project,
            order["id"],
            OrderTransition(version=1, status="draft", evidence="Kontrollert pris"),
            db,
        )
    with as_user(engine, seller) as db:
        result = update_order(
            project,
            order["id"],
            OrderPatch(version=2, items=[{"product_id": product, "quantity": 1}]),
            db,
        )
        assert result["reviewed_at"] is None and result["review_required"]
    with pytest.raises(DBAPIError), as_user(engine, leader) as db:
        row = db.get(Order, order["id"])
        row.review_required = False
        row.version += 1
        db.flush()
