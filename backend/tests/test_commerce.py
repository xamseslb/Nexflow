"""Financial snapshots, lifecycle concurrency and tenant isolation for commerce."""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from threading import Barrier
from uuid import uuid4

import pytest
from db_helpers import as_user, historical_order
from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import func, select, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from app.commerce import (
    create_agreement,
    add_message,
    create_order,
    create_product,
    order_detail,
    page_orders,
    transition_order,
    update_order,
    update_product,
    request_digest,
)
from app.commerce_models import Order, OrderMessage
from app.commerce_schemas import (
    AgreementCreate,
    CatalogCreate,
    CatalogPatch,
    MessageCreate,
    OrderCreate,
    OrderPatch,
    OrderTransition,
    OrderItemInput,
)
from app.models import Lead, Meeting, Membership, Product, Project, Sale
from app.meeting_workflow import MeetingResult, record_meeting_result


@pytest.mark.postgres
@pytest.mark.parametrize("months", [1, 6, 12, 24])
def test_installment_term_preserves_catalog_totals_and_retries(commerce_data, months):
    engine, users, projects, lead, products = commerce_data
    body = OrderCreate(
        lead_id=lead,
        idempotency_key=uuid4(),
        payment_months=months,
        items=[{"product_id": products[0], "quantity": 2}, {"product_id": products[1]}],
    )
    with as_user(engine, users[0]) as db:
        created = create_order(projects[0], body, db)
        assert created["payment_months"] == months
        assert created["totals"] == {"one_time": 20000, "monthly": 10500, "yearly": 0}
        assert created["status"] == "draft"
    with Session(engine) as db, db.begin():
        db.get(Product, products[0]).price_ore = 99999
    with as_user(engine, users[0]) as db:
        again = create_order(projects[0], body, db)
        assert again["id"] == created["id"]
        assert order_detail(projects[0], created["id"], db)["totals"]["one_time"] == 20000
    with as_user(engine, users[0]) as db, pytest.raises(HTTPException):
        create_order(
            projects[0], body.model_copy(update={"payment_months": 6 if months == 1 else 1}), db
        )
    with pytest.raises(DBAPIError), as_user(engine, users[0]) as db:
        db.execute(
            text("UPDATE hub.orders SET payment_months=12 WHERE id=:id"), {"id": created["id"]}
        )


@pytest.mark.postgres
def test_subscription_is_never_treated_as_installment_principal(commerce_data):
    engine, users, projects, lead, products = commerce_data
    body = new_order(lead, products[1], payment_months=12)
    with as_user(engine, users[0]) as db, pytest.raises(HTTPException) as error:
        create_order(projects[0], body, db)
    assert error.value.status_code == 422
    with as_user(engine, users[0]) as db:
        created = create_order(projects[0], new_order(lead, products[0], payment_months=12), db)
    with as_user(engine, users[0]) as db, pytest.raises(HTTPException):
        update_order(
            projects[0],
            created["id"],
            OrderPatch(version=1, items=[{"product_id": products[1]}]),
            db,
        )


@pytest.mark.parametrize("months", [0, 2, 36, True, "12", 12.0])
def test_invalid_installment_terms_are_rejected(months):
    with pytest.raises(ValidationError):
        OrderCreate(
            lead_id=uuid4(),
            idempotency_key=uuid4(),
            payment_months=months,
            items=[{"product_id": uuid4()}],
        )


@pytest.mark.postgres
def test_direct_agreement_without_catalog_waits_for_review_and_retries_once(tenant_data):
    engine, users, _, projects, lead = tenant_data
    body = AgreementCreate(
        lead_id=lead,
        description="Nettside med fem sider",
        price_ore=2500000,
        monthly_price_ore=49900,
        price_includes_vat=False,
        evidence="Kunden bekreftet per e-post, referanse TEST-AVTALE",
        idempotency_key=uuid4(),
    )
    with as_user(engine, users[0]) as db:
        assert list(db.scalars(select(Product))) == []
        created = create_agreement(projects[0], body, db)
        assert created["status"] == "draft"
        assert created["confirmed_at"] is None
        assert created["can_edit"] and created["review_required"]
        assert created["totals"] == {"one_time": 2500000, "monthly": 49900, "yearly": 0}
        assert all(item["product_id"] is None for item in created["items"])
    with as_user(engine, users[0]) as db:
        retried = create_agreement(projects[0], body, db)
        assert retried["id"] == created["id"]
        detail = order_detail(projects[0], created["id"], db)
        assert len(detail["messages"]) == 1
        assert all(m["evidence"] == body.evidence for m in detail["messages"])
        assert db.scalar(select(func.count()).select_from(Order)) == 1
        assert db.scalar(select(func.count()).select_from(Sale)) == 0
        customer = db.get(Lead, lead)
        assert customer.status == "new"
        assert customer.callback_at is None
        assert customer.reserved_by is None
    with as_user(engine, users[0]) as db, pytest.raises(HTTPException):
        create_agreement(projects[0], body.model_copy(update={"price_ore": 100}), db)
    for user in users[1:]:
        with as_user(engine, user) as db:
            assert db.get(Order, created["id"]) is None
    with pytest.raises(DBAPIError), as_user(engine, users[0]) as db:
        row = db.get(Order, created["id"])
        row.reviewed_by = users[0]
        row.reviewed_at = datetime.now(timezone.utc)
        row.review_note = "Seller cannot approve own order"
        row.version += 1
        db.flush()


@pytest.mark.postgres
def test_historical_agreement_customer_lifecycle_and_meeting_without_product_sale(tenant_data):
    engine, users, partners, projects, lead = tenant_data
    pid, mid = projects[0], uuid4()
    stamp = datetime.now(timezone.utc)
    with Session(engine) as db, db.begin():
        db.get(Membership, (pid, users[0])).role = "leader"
        customer = db.get(Lead, lead)
        customer.status = "callback"
        customer.callback_at = stamp + timedelta(days=1)
        customer.reserved_by = users[0]
        customer.reserved_until = stamp + timedelta(minutes=5)
        db.add(
            Meeting(
                id=mid,
                project_id=pid,
                partner_id=partners[0],
                lead_id=lead,
                booker_id=users[0],
                closer_id=users[0],
                starts_at=stamp - timedelta(hours=2),
                ends_at=stamp - timedelta(hours=1),
                qualification={"needs": "Nettside"},
            )
        )
    body = AgreementCreate(
        lead_id=lead,
        description="Ny nettside",
        price_ore=1200000,
        price_includes_vat=False,
        evidence="Bekreftet per e-post",
        idempotency_key=uuid4(),
    )
    with as_user(engine, users[0]) as db:
        first = historical_order(engine, users[0], pid, body, confirmed=True)
        second = historical_order(
            engine,
            users[0],
            pid,
            body.model_copy(update={"idempotency_key": uuid4()}),
            confirmed=True,
        )
    with as_user(engine, users[0]) as db:
        customer = db.get(Lead, lead)
        assert (
            customer.status,
            customer.callback_at,
            customer.reserved_by,
            customer.reserved_until,
        ) == ("sold", None, None, None)
        assert db.scalar(select(func.count()).select_from(Sale)) == 0
        assert (
            record_meeting_result(pid, mid, MeetingResult(outcome="sold"), db)["outcome"] == "sold"
        )
        transition_order(
            pid,
            first["id"],
            OrderTransition(
                version=first["version"], status="cancelled", evidence="Første avtale erstattet"
            ),
            db,
        )
    with as_user(engine, users[0]) as db:
        assert db.get(Lead, lead).status == "sold"  # Another confirmed agreement remains.
        transition_order(
            pid,
            second["id"],
            OrderTransition(
                version=second["version"], status="cancelled", evidence="Kunden kansellerte"
            ),
            db,
        )
    with as_user(engine, users[0]) as db:
        assert db.get(Lead, lead).status == "new"
        third = historical_order(
            engine,
            users[0],
            pid,
            body.model_copy(update={"idempotency_key": uuid4()}),
            confirmed=True,
        )
        transition_order(
            pid,
            third["id"],
            OrderTransition(
                version=third["version"], status="completed", evidence="Nettsiden levert"
            ),
            db,
        )
    with as_user(engine, users[0]) as db:
        assert db.get(Lead, lead).status == "sold"


@pytest.mark.postgres
def test_cancelling_historical_agreement_preserves_other_sellers_confirmed_customer(tenant_data):
    engine, users, _, projects, lead = tenant_data
    body = AgreementCreate(
        lead_id=lead,
        description="Ny nettside",
        price_ore=900000,
        price_includes_vat=False,
        evidence="Kundens bekreftelse",
        idempotency_key=uuid4(),
    )
    with as_user(engine, users[0]) as db:
        first = historical_order(engine, users[0], projects[0], body, confirmed=True)
    with as_user(engine, users[1]) as db:
        second = historical_order(
            engine,
            users[1],
            projects[0],
            body.model_copy(update={"idempotency_key": uuid4()}),
            confirmed=True,
        )
    with as_user(engine, users[0]) as db:
        assert db.get(Order, second["id"]) is None
        transition_order(
            projects[0],
            first["id"],
            OrderTransition(
                version=first["version"], status="cancelled", evidence="Erstattet av annen avtale"
            ),
            db,
        )
    with as_user(engine, users[0]) as db:
        assert db.get(Lead, lead).status == "sold"
        assert db.get(Order, second["id"]) is None


@pytest.mark.postgres
def test_direct_agreement_keeps_customer_and_project_guards(tenant_data):
    engine, users, _, projects, lead = tenant_data
    body = AgreementCreate(
        lead_id=lead,
        description="Ny nettside",
        price_ore=10000,
        price_includes_vat=True,
        evidence="Bekreftet per e-post",
        idempotency_key=uuid4(),
    )
    for flag in ("blocked", "review_required"):
        with Session(engine) as db, db.begin():
            setattr(db.get(Lead, lead), flag, True)
        with as_user(engine, users[0]) as db, pytest.raises(HTTPException):
            create_agreement(projects[0], body, db)
        with Session(engine) as db, db.begin():
            setattr(db.get(Lead, lead), flag, False)
    with as_user(engine, users[0]) as db, pytest.raises(HTTPException):
        create_agreement(projects[1], body, db)
    with Session(engine) as db, db.begin():
        db.get(Project, projects[0]).active = False
    with as_user(engine, users[0]) as db, pytest.raises(HTTPException):
        create_agreement(projects[0], body, db)


@pytest.mark.parametrize(
    "change",
    [
        {"price_ore": True},
        {"price_ore": 0},
        {"monthly_price_ore": -1},
        {"description": "   "},
        {"evidence": "  "},
        {"items": []},
    ],
)
def test_direct_agreement_requires_valid_amounts_and_confirmation(change):
    payload = dict(
        lead_id=uuid4(),
        description="Ny nettside",
        price_ore=10000,
        price_includes_vat=False,
        evidence="Kundens e-post",
        idempotency_key=uuid4(),
    )
    with pytest.raises(ValidationError):
        AgreementCreate(**{**payload, **change})


@pytest.fixture
def commerce_data(tenant_data):
    engine, users, partners, projects, lead_id = tenant_data
    products = [uuid4(), uuid4(), uuid4()]
    with Session(engine) as db, db.begin():
        for index, product_id in enumerate(products):
            foreign = index == 2
            db.add(
                Product(
                    id=product_id,
                    project_id=projects[int(foreign)],
                    partner_id=partners[int(foreign)],
                    name=f"Product {index}",
                    price_ore=10000 + index * 500,
                    hub_bps=1000,
                    seller_bps=2000,
                    billing_interval="monthly" if index == 1 else "one_time",
                )
            )
    return engine, users, projects, lead_id, products


def new_order(lead_id, product_id, **extra):
    return OrderCreate(
        lead_id=lead_id,
        items=[{"product_id": product_id, "quantity": 2}],
        idempotency_key=uuid4(),
        **extra,
    )


def promote(engine, project, user):
    with Session(engine) as db, db.begin():
        db.execute(
            Membership.__table__.update()
            .where(Membership.project_id == project, Membership.user_id == user)
            .values(role="leader")
        )


def test_input_rejects_client_prices_boolean_money_and_undocumented_replies():
    with pytest.raises(ValidationError):
        CatalogCreate(name="   ", price_ore=100)
    with pytest.raises(ValidationError):
        CatalogCreate(name="Plan", price_ore=True)
    with pytest.raises(ValidationError):
        CatalogCreate(name="Plan", price_ore=100, hub_bps=9000, seller_bps=2000)
    with pytest.raises(ValidationError):
        MessageCreate(direction="inbound", body="OK", idempotency_key=uuid4())
    with pytest.raises(ValidationError):
        OrderCreate(
            lead_id=uuid4(),
            items=[{"product_id": uuid4(), "quantity": 1, "unit_price_ore": 1}],
            idempotency_key=uuid4(),
        )


@pytest.mark.postgres
def test_price_snapshot_retry_and_separate_recurring_totals(commerce_data):
    engine, users, projects, lead, products = commerce_data
    body = OrderCreate(
        lead_id=lead,
        items=[
            {"product_id": products[0], "quantity": 2},
            {"product_id": products[1], "quantity": 3},
        ],
        idempotency_key=uuid4(),
    )
    with as_user(engine, users[0]) as db:
        created = create_order(projects[0], body, db)
        assert created["totals"] == {"one_time": 20000, "monthly": 31500, "yearly": 0}
    with Session(engine) as db, db.begin():
        db.get(Product, products[0]).price_ore = 99900
    with as_user(engine, users[0]) as db:
        retried = create_order(projects[0], body, db)
        assert retried["id"] == created["id"]
        assert retried["items"][0]["unit_price_ore"] == 10000
        assert db.scalar(select(func.count()).select_from(Sale)) == 0
    with as_user(engine, users[0]) as db, pytest.raises(HTTPException) as error:
        create_order(projects[0], body.model_copy(update={"note": "different request"}), db)
    assert error.value.status_code == 409


@pytest.mark.postgres
def test_order_rejects_foreign_inactive_and_duplicate_products(commerce_data):
    engine, users, projects, lead, products = commerce_data
    with as_user(engine, users[0]) as db, pytest.raises(HTTPException) as error:
        create_order(projects[0], new_order(lead, products[2]), db)
    assert error.value.status_code == 422
    with Session(engine) as db, db.begin():
        db.get(Product, products[0]).active = False
    with as_user(engine, users[0]) as db, pytest.raises(HTTPException):
        create_order(projects[0], new_order(lead, products[0]), db)
    with as_user(engine, users[0]) as db, pytest.raises(HTTPException):
        create_order(
            projects[0],
            OrderCreate(
                lead_id=lead,
                items=[{"product_id": products[1]}, {"product_id": products[1]}],
                idempotency_key=uuid4(),
            ),
            db,
        )


@pytest.mark.postgres
def test_orders_and_messages_hidden_from_other_seller_and_partner(commerce_data):
    engine, users, projects, lead, products = commerce_data
    with as_user(engine, users[0]) as db:
        order = create_order(projects[0], new_order(lead, products[0]), db)
        message = add_message(
            projects[0],
            order["id"],
            MessageCreate(direction="internal", body="Private note", idempotency_key=uuid4()),
            db,
        )
    for user in users[1:]:
        with as_user(engine, user) as db:
            assert db.get(Order, order["id"]) is None
            assert db.get(OrderMessage, message["id"]) is None
    with as_user(engine, users[1]) as db, pytest.raises(HTTPException) as error:
        order_detail(projects[0], order["id"], db)
    assert error.value.status_code == 404
    promote(engine, projects[0], users[1])
    with as_user(engine, users[1]) as db:
        assert order_detail(projects[0], order["id"], db)["messages"][0]["body"] == "Private note"


@pytest.mark.postgres
def test_catalog_manager_permissions_and_optimistic_version(commerce_data):
    engine, users, projects, _, products = commerce_data
    with as_user(engine, users[0]) as db, pytest.raises(HTTPException) as error:
        create_product(projects[0], CatalogCreate(name="Restricted", price_ore=900), db)
    assert error.value.status_code == 403
    with pytest.raises(DBAPIError), as_user(engine, users[0]) as db:
        db.execute(
            Product.__table__.insert().values(
                id=uuid4(),
                project_id=projects[0],
                partner_id=db.get(Project, projects[0]).partner_id,
                name="Direct write",
                price_ore=100,
                hub_bps=0,
                seller_bps=0,
                rule_version=1,
            )
        )
    promote(engine, projects[0], users[1])
    with as_user(engine, users[1]) as db:
        updated = update_product(
            projects[0], products[0], CatalogPatch(expected_version=1, price_ore=12500), db
        )
        assert updated["rule_version"] == 2
    with as_user(engine, users[1]) as db, pytest.raises(HTTPException) as error:
        update_product(projects[0], products[0], CatalogPatch(expected_version=1, name="stale"), db)
    assert error.value.status_code == 409


@pytest.mark.postgres
def test_historical_lifecycle_records_evidence_and_never_creates_approved_sale(commerce_data):
    engine, users, projects, lead, products = commerce_data
    with as_user(engine, users[0]) as db:
        order = historical_order(engine, users[0], projects[0], new_order(lead, products[0]))
    with as_user(engine, users[0]) as db, pytest.raises(HTTPException):
        transition_order(
            projects[0],
            order["id"],
            OrderTransition(version=1, status="completed", evidence="Not a valid shortcut"),
            db,
        )
    for version, state in enumerate(["offered", "customer_confirmed", "completed"], start=1):
        with as_user(engine, users[0]) as db:
            result = transition_order(
                projects[0],
                order["id"],
                OrderTransition(version=version, status=state, evidence=f"Documented {state}"),
                db,
            )
            assert result["status"] == state
            assert result["version"] == version + 1
    with as_user(engine, users[0]) as db:
        detail = order_detail(projects[0], order["id"], db)
        assert len(detail["messages"]) == 3
        assert all(m["source"] == "workflow" for m in detail["messages"])
        assert detail["messages"][1]["evidence"] == "Documented customer_confirmed"
        assert db.scalar(select(func.count()).select_from(Sale)) == 0
    with as_user(engine, users[0]) as db, pytest.raises(HTTPException):
        update_order(projects[0], order["id"], OrderPatch(version=4, note="late edit"), db)


@pytest.mark.postgres
def test_stale_draft_edit_rejected_and_offered_price_database_guard(commerce_data):
    engine, users, projects, lead, products = commerce_data
    with as_user(engine, users[0]) as db:
        order = historical_order(engine, users[0], projects[0], new_order(lead, products[0]))
        update_order(projects[0], order["id"], OrderPatch(version=1, note="Latest"), db)
    with as_user(engine, users[0]) as db, pytest.raises(HTTPException) as error:
        update_order(projects[0], order["id"], OrderPatch(version=1, note="Stale"), db)
    assert error.value.status_code == 409
    with as_user(engine, users[0]) as db:
        transition_order(
            projects[0],
            order["id"],
            OrderTransition(version=2, status="offered", evidence="Email archive 001"),
            db,
        )
    with pytest.raises(DBAPIError), as_user(engine, users[0]) as db:
        row = db.get(Order, order["id"])
        row.items = [{**row.items[0], "unit_price_ore": 1, "line_total_ore": 2}]
        row.total_ore = 2
        row.version += 1
        db.flush()


@pytest.mark.postgres
def test_messages_idempotent_immutable_and_do_not_accept_order(commerce_data):
    engine, users, projects, lead, products = commerce_data
    body = MessageCreate(
        direction="inbound", body="OK", evidence="Recorded email reference", idempotency_key=uuid4()
    )
    with as_user(engine, users[0]) as db:
        order = create_order(projects[0], new_order(lead, products[0]), db)
        first = add_message(projects[0], order["id"], body, db)
        retried = add_message(projects[0], order["id"], body, db)
        assert first["id"] == retried["id"]
        assert order_detail(projects[0], order["id"], db)["status"] == "draft"
    with pytest.raises(DBAPIError), as_user(engine, users[0]) as db:
        db.execute(
            text("UPDATE hub.order_messages SET body = 'tampered' WHERE id=:id"),
            {"id": first["id"]},
        )
    with as_user(engine, users[0]) as db, pytest.raises(HTTPException):
        add_message(
            projects[0],
            order["id"],
            body.model_copy(
                update={
                    "occurred_at": datetime.now(timezone.utc) + timedelta(days=1),
                    "idempotency_key": uuid4(),
                }
            ),
            db,
        )


@pytest.mark.postgres
def test_summary_covers_full_search_not_page_and_status_filters(commerce_data):
    engine, users, projects, lead, products = commerce_data
    with as_user(engine, users[0]) as db:
        for _ in range(3):
            create_order(
                projects[0],
                new_order(lead, products[0], due_at=datetime.now(timezone.utc) - timedelta(days=1)),
                db,
            )
        page = page_orders(db, projects[0], "Test", "draft", 1, 0, "customer", "asc")
        assert page["total"] == 3
        assert len(page["items"]) == 1
        assert page["summary"]["draft"] == page["summary"]["overdue"] == 3
        none = page_orders(db, projects[0], "%", "", 50, 0)
        assert none["total"] == 0  # Search treats wildcard characters literally.
        empty_state = page_orders(db, projects[0], "Test", "completed", 50, 0)
        assert empty_state["total"] == 0 and empty_state["summary"]["draft"] == 3


@pytest.mark.postgres
def test_simultaneous_retries_create_one_order(commerce_data):
    engine, users, projects, lead, products = commerce_data
    body = new_order(lead, products[0])
    barrier = Barrier(2)

    def create(_):
        with as_user(engine, users[0]) as db:
            barrier.wait(timeout=10)
            return create_order(projects[0], body, db)["id"]

    with ThreadPoolExecutor(max_workers=2) as pool:
        ids = list(pool.map(create, range(2)))
    assert ids[0] == ids[1]


@pytest.mark.postgres
def test_paused_project_blocks_new_orders(commerce_data):
    engine, users, projects, lead, products = commerce_data
    with Session(engine) as db, db.begin():
        db.get(Project, projects[0]).active = False
    with as_user(engine, users[0]) as db, pytest.raises(HTTPException) as error:
        create_order(projects[0], new_order(lead, products[0]), db)
    assert error.value.status_code == 409


@pytest.mark.postgres
def test_offered_order_keeps_management_and_can_reschedule_without_changing_prices(commerce_data):
    engine, users, projects, lead, products = commerce_data
    old_due = datetime.now(timezone.utc) - timedelta(days=1)
    new_due = datetime.now(timezone.utc) + timedelta(days=2)
    with as_user(engine, users[0]) as db:
        order = historical_order(
            engine, users[0], projects[0], new_order(lead, products[0], due_at=old_due)
        )
        offered = transition_order(
            projects[0],
            order["id"],
            OrderTransition(version=1, status="offered", evidence="Email archive reference"),
            db,
        )
        assert offered["can_manage"] is True and offered["can_edit"] is False
        rescheduled = update_order(
            projects[0],
            order["id"],
            OrderPatch(version=2, due_at=new_due, note="Kunden ønsker oppfølging senere"),
            db,
        )
        assert rescheduled["due_at"] == new_due
        assert rescheduled["items"] == order["items"]
        assert rescheduled["total_ore"] == order["total_ore"]
        assert page_orders(db, projects[0], "", "", 50, 0)["summary"]["overdue"] == 0
    with as_user(engine, users[0]) as db, pytest.raises(HTTPException) as error:
        update_order(
            projects[0],
            order["id"],
            OrderPatch(version=3, items=[{"product_id": products[1], "quantity": 1}]),
            db,
        )
    assert error.value.status_code == 409
    with Session(engine) as db, db.begin():
        db.get(Project, projects[0]).active = False
    with as_user(engine, users[0]) as db:
        assert order_detail(projects[0], order["id"], db)["can_manage"] is False


@pytest.mark.postgres
def test_mixed_tax_basis_rejected_on_create_and_draft_edit(commerce_data):
    engine, users, projects, lead, products = commerce_data
    with Session(engine) as db, db.begin():
        db.get(Product, products[1]).price_includes_vat = False
    mixed = [{"product_id": products[0], "quantity": 1}, {"product_id": products[1], "quantity": 1}]
    with as_user(engine, users[0]) as db, pytest.raises(HTTPException) as error:
        create_order(
            projects[0], OrderCreate(lead_id=lead, items=mixed, idempotency_key=uuid4()), db
        )
    assert error.value.status_code == 422
    with as_user(engine, users[0]) as db:
        order = create_order(projects[0], new_order(lead, products[0]), db)
    with as_user(engine, users[0]) as db, pytest.raises(HTTPException) as error:
        update_order(projects[0], order["id"], OrderPatch(version=1, items=mixed), db)
    assert error.value.status_code == 422


@pytest.mark.postgres
@pytest.mark.parametrize("months", [1, 6, 12, 24])
def test_package_prices_are_trusted_frozen_and_separate(commerce_data, months):
    engine, users, projects, lead, products = commerce_data
    promote(engine, projects[0], users[1])
    with as_user(engine, users[1]) as db:
        package = create_product(
            projects[0],
            CatalogCreate(
                name="Website package",
                price_ore=3000000,
                is_package=True,
                maintenance_price_ore=49900,
            ),
            db,
        )
    body = OrderCreate(
        lead_id=lead,
        idempotency_key=uuid4(),
        payment_months=months,
        items=[{"product_id": package["id"]}],
    )
    with as_user(engine, users[0]) as db:
        order = create_order(projects[0], body, db)
        assert order["totals"] == {"one_time": 3000000, "monthly": 49900, "yearly": 0}
        assert [item["component"] for item in order["items"]] == ["website", "maintenance"]
    with as_user(engine, users[0]) as db, pytest.raises(HTTPException) as denied:
        update_product(
            projects[0], package["id"], CatalogPatch(expected_version=1, price_ore=1), db
        )
    assert denied.value.status_code == 403
    with as_user(engine, users[1]) as db:
        update_product(
            projects[0],
            package["id"],
            CatalogPatch(expected_version=1, price_ore=4000000, maintenance_price_ore=69900),
            db,
        )
    with as_user(engine, users[0]) as db:
        retried = create_order(projects[0], body, db)
        assert retried["id"] == order["id"]
        assert retried["totals"] == order["totals"]
        assert retried["payment_months"] == months


@pytest.mark.postgres
def test_package_terms_and_partial_updates_are_enforced(commerce_data):
    engine, users, projects, lead, products = commerce_data
    promote(engine, projects[0], users[1])
    with as_user(engine, users[1]) as db:
        package = create_product(
            projects[0],
            CatalogCreate(
                name="Limited package", price_ore=3000000, is_package=True, payment_terms=[1, 12]
            ),
            db,
        )
    for changes in [
        {"billing_interval": "monthly"},
        {"payment_terms": [6]},
        {"payment_terms": [1, 12, 12]},
    ]:
        with as_user(engine, users[1]) as db, pytest.raises(HTTPException) as invalid:
            update_product(
                projects[0], package["id"], CatalogPatch(expected_version=1, **changes), db
            )
        assert invalid.value.status_code == 422
    for term, quantity, extra in [(24, 1, []), (12, 2, []), (12, 1, [{"product_id": products[0]}])]:
        body = OrderCreate(
            lead_id=lead,
            idempotency_key=uuid4(),
            payment_months=term,
            items=[{"product_id": package["id"], "quantity": quantity}, *extra],
        )
        with as_user(engine, users[0]) as db, pytest.raises(HTTPException) as invalid:
            create_order(projects[0], body, db)
        assert invalid.value.status_code == 422


@pytest.mark.parametrize("terms", [[True], ["1"], [1, 2], [6], [1, 1]])
def test_invalid_package_terms(terms):
    with pytest.raises(ValidationError):
        CatalogCreate(name="Package", price_ore=3000000, is_package=True, payment_terms=terms)


@pytest.mark.parametrize("percent", [-1, 1, 4, 100, 101, True, "10", 5.5])
def test_invalid_discount_rejected(percent):
    with pytest.raises(ValidationError):
        OrderItemInput(product_id=uuid4(), discount_percent=percent)


def test_discount_defaults_keep_old_idempotency_hash():
    import hashlib
    import json

    body = OrderCreate(lead_id=uuid4(), idempotency_key=uuid4(), items=[{"product_id": uuid4()}])
    old = body.model_dump(mode="json")
    old.pop("payment_months")
    old["items"][0].pop("discount_percent")
    old["items"][0].pop("discount_reason")
    assert (
        request_digest(body) == hashlib.sha256(json.dumps(old, sort_keys=True).encode()).hexdigest()
    )


@pytest.mark.postgres
@pytest.mark.parametrize(
    "percent,price,expected",
    [(5, 3000000, 2850000), (10, 3000000, 2700000), (17, 10001, 8301), (99, 3000000, 30000)],
)
def test_seller_discount_is_frozen_maintenance_unchanged_and_editable(
    commerce_data, percent, price, expected
):
    engine, users, projects, lead, products = commerce_data
    promote(engine, projects[0], users[1])
    with as_user(engine, users[1]) as db:
        package = create_product(
            projects[0],
            CatalogCreate(
                name="Discount package",
                price_ore=price,
                is_package=True,
                maintenance_price_ore=49900,
            ),
            db,
        )
    body = OrderCreate(
        lead_id=lead,
        idempotency_key=uuid4(),
        payment_months=12,
        items=[
            {
                "product_id": package["id"],
                "discount_percent": percent,
                "discount_reason": "Kampanje",
            }
        ],
    )
    with as_user(engine, users[0]) as db:
        order = create_order(projects[0], body, db)
        assert order["totals"] == {"one_time": expected, "monthly": 49900, "yearly": 0}
        website, maintenance = order["items"]
        assert website["original_unit_price_ore"] == price
        assert website["discount_ore"] == price - expected
        assert website["discount_reason"] == "Kampanje"
        assert "discount_percent" not in maintenance
    with as_user(engine, users[1]) as db:
        update_product(
            projects[0], package["id"], CatalogPatch(expected_version=1, price_ore=4000000), db
        )
    with as_user(engine, users[0]) as db:
        assert create_order(projects[0], body, db)["totals"] == order["totals"]
        assert order_detail(projects[0], order["id"], db)["items"] == order["items"]
        updated = update_order(
            projects[0],
            order["id"],
            OrderPatch(version=1, items=[{"product_id": package["id"], "discount_percent": 20}]),
            db,
        )
        assert updated["totals"]["one_time"] == 3200000
        assert updated["totals"]["monthly"] == 49900
        restored = update_order(
            projects[0],
            order["id"],
            OrderPatch(version=2, items=[{"product_id": package["id"]}]),
            db,
        )
        assert restored["totals"]["one_time"] == 4000000
        assert "discount_percent" not in restored["items"][0]


@pytest.mark.postgres
def test_subscription_cannot_receive_package_discount(commerce_data):
    engine, users, projects, lead, products = commerce_data
    with as_user(engine, users[0]) as db, pytest.raises(HTTPException) as invalid:
        create_order(
            projects[0],
            OrderCreate(
                lead_id=lead,
                idempotency_key=uuid4(),
                items=[{"product_id": products[1], "discount_percent": 10}],
            ),
            db,
        )
    assert invalid.value.status_code == 422
