# Nettsideavtaler, eldre produktordre og deres manuelle dialogjournal.
# Avtaler bruker Order internt; create_agreement krever ikke katalogprodukt.

"""Catalog, order lifecycle and manually recorded customer conversations.

No route sends a message or submits an order to a supplier. External activity
must be recorded with evidence. Delivery integrations can append verified events
later without giving a manual note the meaning of a provider acknowledgement.
"""

import hashlib
import json
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException, Query
from pydantic import ValidationError
from sqlalchemy import Text, exists, func, or_, select, text
from sqlalchemy.orm import Session

from .commerce_models import Order, OrderMessage
from .commerce_schemas import (
    AgreementCreate,
    CatalogCreate,
    CatalogPatch,
    MessageCreate,
    OrderCreate,
    OrderPatch,
    OrderTransition,
)
from .models import Lead, Membership, Product, Project
from .project_access import (
    MANAGERS,
    OPERATORS,
    Db,
    audit,
    lead_for,
    lock_operator,
    now,
    project_access,
)

router = APIRouter(prefix="/api/v1/projects/{project_id}")
ORDER_STATES = {"draft", "offered", "customer_confirmed", "completed", "cancelled"}
TRANSITIONS = {
    "draft": {"offered", "cancelled"},
    "offered": {"customer_confirmed", "cancelled"},
    "customer_confirmed": {"completed", "cancelled"},
    "completed": set(),
    "cancelled": set(),
}


# SEKSJON: Felles tilgang, idempotens og kataloggrunnlag.
def request_digest(body):
    """Keep a retry comparable even if catalog prices change after creation."""
    data = body.model_dump(mode="json")
    # Preserve idempotency keys created before optional installment terms existed.
    if data.get("payment_months") == 1:
        data.pop("payment_months")
    # Optional discount fields must not invalidate retries of pre-discount orders.
    for item in data.get("items", []):
        if item.get("discount_percent") == 0:
            item.pop("discount_percent")
        if item.get("discount_reason") == "":
            item.pop("discount_reason")
    return hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()


def write_project(db, project_id, roles=OPERATORS):
    lock_operator(db)
    project = project_access(db, project_id, roles)
    if not project.active:
        raise HTTPException(409, "Prosjektet er pauset")
    return project


def catalog_payload(product):
    return {
        key: getattr(product, key)
        for key in (
            "id",
            "name",
            "sku",
            "description",
            "category",
            "price_ore",
            "price_includes_vat",
            "billing_interval",
            "active",
            "is_package",
            "maintenance_price_ore",
            "payment_terms",
            "hub_bps",
            "seller_bps",
            "rule_version",
        )
    }


@router.get("/catalog")
def catalog(project_id: UUID, db: Session = Db):
    project_access(db, project_id)
    return [
        catalog_payload(product)
        for product in db.scalars(
            select(Product)
            .where(Product.project_id == project_id)
            .order_by(func.lower(Product.name), Product.id)
        )
    ]


@router.post("/catalog", status_code=201)
def create_product(project_id: UUID, body: CatalogCreate, db: Session = Db):
    project = write_project(db, project_id, MANAGERS)
    product = Product(project_id=project.id, partner_id=project.partner_id, **body.model_dump())
    db.add(product)
    db.flush()
    audit(db, project, "product.created", product.id)
    return catalog_payload(product)


@router.patch("/catalog/{product_id}")
def update_product(project_id: UUID, product_id: UUID, body: CatalogPatch, db: Session = Db):
    project = write_project(db, project_id, MANAGERS)
    product = db.scalar(
        select(Product)
        .where(Product.project_id == project_id, Product.id == product_id)
        .with_for_update()
    )
    if not product:
        raise HTTPException(404, "Produktet finnes ikke i prosjektet")
    if product.rule_version != body.expected_version:
        raise HTTPException(409, "Produktet er endret. Last inn på nytt før du lagrer.")
    changes = body.model_dump(exclude_unset=True, exclude={"expected_version"})
    # Validate the resulting catalog entry, including fields omitted by a PATCH.
    merged = {key: getattr(product, key) for key in CatalogCreate.model_fields}
    try:
        CatalogCreate.model_validate({**merged, **changes})
    except ValidationError as exc:
        raise HTTPException(422, str(exc)) from exc
    if (
        changes.get("hub_bps", product.hub_bps) + changes.get("seller_bps", product.seller_bps)
        > 10000
    ):
        raise HTTPException(422, "Samlet provisjonsandel kan ikke overstige 100 prosent")
    for key, value in changes.items():
        setattr(product, key, value)
    product.rule_version += 1
    db.flush()
    audit(
        db,
        project,
        "product.updated",
        product.id,
        {"fields": list(changes), "version": product.rule_version},
    )
    return catalog_payload(product)


# SEKSJON: Prisgrunnlag kopieres til historiske linjer før ordren opprettes.
def snapshot_items(db, project_id, requested, payment_months=1):
    ids = [item.product_id for item in requested]
    if len(ids) != len(set(ids)):
        raise HTTPException(422, "Samle samme produkt på én ordrelinje")
    # Fetch every price in one MVCC snapshot. A concurrent catalog edit applies to
    # the next offer, never to just part of this offer's price calculation.
    products = {
        product.id: product
        for product in db.scalars(
            select(Product)
            .where(Product.project_id == project_id, Product.id.in_(ids))
            .order_by(Product.id)
        )
    }
    if any(pid not in products or not products[pid].active for pid in ids):
        raise HTTPException(422, "Velg aktive produkter fra dette prosjektet")
    # No tax-rate engine exists yet. Adding gross and net prices would make the
    # displayed total ambiguous, so an offer must use one declared tax basis.
    if len({product.price_includes_vat for product in products.values()}) > 1:
        raise HTTPException(
            422, "Velg produkter med samme prisgrunnlag: alle inkl. eller alle ekskl. mva."
        )
    rows = []
    for item in requested:
        product = products[item.product_id]
        if item.discount_percent and not product.is_package:
            raise HTTPException(422, "Rabatt gjelder nettsidepakker, ikke løpende abonnement")
        if product.is_package:
            if len(requested) != 1 or item.quantity != 1:
                raise HTTPException(422, "Velg én nettsidepakke per bestilling")
            if payment_months not in product.payment_terms:
                raise HTTPException(422, "Betalingsmåten er ikke tilgjengelig for denne pakken")
        rows.append(
            {
                "product_id": str(product.id),
                "name": product.name,
                "sku": product.sku,
                "description": product.description,
                "category": product.category,
                "quantity": item.quantity,
                "unit_price_ore": product.price_ore,
                "line_total_ore": product.price_ore * item.quantity,
                "billing_interval": product.billing_interval,
                "price_includes_vat": product.price_includes_vat,
                "rule_version": product.rule_version,
            }
        )
        if product.is_package:
            rows[-1]["component"] = "website"
            rows[-1]["payment_terms"] = product.payment_terms
            website = rows[-1]
            if product.maintenance_price_ore:
                rows.append(
                    {
                        **rows[-1],
                        "component": "maintenance",
                        "name": f"Vedlikehold – {product.name}",
                        "unit_price_ore": product.maintenance_price_ore,
                        "line_total_ore": product.maintenance_price_ore,
                        "billing_interval": "monthly",
                    }
                )
            if item.discount_percent:
                # Round savings once to nearest øre using integer arithmetic. Maintenance
                # was copied above and stays at its full catalog price, never discounted.
                savings = (product.price_ore * item.discount_percent + 50) // 100
                if product.price_ore - savings < 1:
                    raise HTTPException(422, "Nettsideprisen etter rabatt må være minst ett øre")
                website.update(
                    original_unit_price_ore=product.price_ore,
                    discount_percent=item.discount_percent,
                    discount_ore=savings,
                    discount_reason=item.discount_reason.strip(),
                    unit_price_ore=product.price_ore - savings,
                    line_total_ore=product.price_ore - savings,
                )
    return rows


# SEKSJON: Tilgangsavgrenset lesing og responsbygging.
def visible_orders(db, project_id):
    project_access(db, project_id, OPERATORS)
    query = select(Order).where(Order.project_id == project_id)
    role = db.get(Membership, (project_id, db.info["user_id"])).role
    if role not in MANAGERS:
        query = query.where(Order.seller_id == db.info["user_id"])
    return query


def order_for(db, project_id, order_id, lock=False):
    query = visible_orders(db, project_id).where(Order.id == order_id)
    if lock:
        query = query.with_for_update()
    order = db.scalar(query)
    if not order:
        raise HTTPException(404, "Ordren finnes ikke eller du har ikke tilgang")
    return order


def message_payload(message):
    return {
        key: getattr(message, key)
        for key in (
            "id",
            "created_at",
            "created_by",
            "direction",
            "body",
            "evidence",
            "source",
            "occurred_at",
        )
    }


def order_payload(db, order, lead=None):
    lead = lead or lead_for(db, order.project_id, order.lead_id)
    can_manage = bool(db.get(Project, order.project_id).active)
    totals = {"one_time": 0, "monthly": 0, "yearly": 0}
    for item in order.items:
        totals[item["billing_interval"]] += item["line_total_ore"]
    return {
        **{
            key: getattr(order, key)
            for key in (
                "id",
                "lead_id",
                "seller_id",
                "status",
                "items",
                "total_ore",
                "payment_months",
                "note",
                "due_at",
                "created_at",
                "updated_at",
                "offered_at",
                "confirmed_at",
                "completed_at",
                "version",
                "review_required",
                "reviewed_by",
                "reviewed_at",
                "review_note",
            )
        },
        "number": f"N-{str(order.id)[:8].upper()}",
        "customer": {key: getattr(lead, key) for key in ("company", "contact", "phone", "city")},
        "totals": totals,
        "can_manage": can_manage,
        "can_edit": can_manage and order.status == "draft",
        "can_review": can_manage
        and order.status == "draft"
        and db.get(Membership, (order.project_id, db.info["user_id"])).role in MANAGERS,
        "signing_status": "not_connected" if order.review_required else "legacy_record",
    }


def page_orders(db, project_id, search, status, limit, offset, sort="created_at", direction="desc"):
    query = visible_orders(db, project_id).join(Lead, Order.lead_id == Lead.id)
    if search.strip():
        term = search.strip()
        query = query.where(
            or_(
                Lead.company.icontains(term, autoescape=True),
                Lead.contact.icontains(term, autoescape=True),
                Lead.phone.icontains(term, autoescape=True),
                func.concat("N-", func.upper(func.substr(Order.id.cast(Text), 1, 8))).icontains(
                    term, autoescape=True
                ),
            )
        )
    # Summary is computed over the full search result, before pagination or the status tab.
    summary = dict.fromkeys([*sorted(ORDER_STATES), "overdue", "replied"], 0)
    base = query.subquery()
    for state, count in db.execute(select(base.c.status, func.count()).group_by(base.c.status)):
        summary[state] = count
    summary["overdue"] = db.scalar(
        select(func.count())
        .select_from(base)
        .where(base.c.due_at < now(), base.c.status.not_in(["completed", "cancelled"]))
    )
    replied = exists(
        select(OrderMessage.id).where(
            OrderMessage.order_id == Order.id, OrderMessage.direction == "inbound"
        )
    )
    summary["replied"] = db.scalar(
        select(func.count()).select_from(query.where(replied).subquery())
    )
    if status:
        if status == "replied":
            query = query.where(replied)
        elif status == "overdue":
            query = query.where(
                Order.due_at < now(), Order.status.not_in(["completed", "cancelled"])
            )
        elif status in ORDER_STATES:
            query = query.where(Order.status == status)
        else:
            raise HTTPException(422, "Ukjent ordrefilter")
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    columns = {
        "created_at": Order.created_at,
        "number": Order.id,
        "customer": func.lower(Lead.company),
        "due_at": Order.due_at,
    }
    if sort not in columns or direction not in {"asc", "desc"}:
        raise HTTPException(422, "Ukjent sortering")
    sort_column = columns[sort].asc() if direction == "asc" else columns[sort].desc()
    orders = list(
        db.scalars(query.order_by(sort_column.nulls_last(), Order.id).offset(offset).limit(limit))
    )
    ids = [order.id for order in orders]
    # One query for the visible page, rather than one query per inbox preview.
    leads = {
        lead.id: lead
        for lead in db.scalars(select(Lead).where(Lead.id.in_([o.lead_id for o in orders])))
    }
    latest = {
        m.order_id: m
        for m in db.scalars(
            select(OrderMessage)
            .where(OrderMessage.order_id.in_(ids))
            .distinct(OrderMessage.order_id)
            .order_by(OrderMessage.order_id, OrderMessage.created_at.desc(), OrderMessage.id.desc())
        )
    }
    counts = dict(
        db.execute(
            select(OrderMessage.order_id, func.count())
            .where(OrderMessage.order_id.in_(ids))
            .group_by(OrderMessage.order_id)
        ).all()
    )
    return {
        "items": [
            {
                **order_payload(db, order, leads[order.lead_id]),
                "latest_message": message_payload(latest[order.id]) if order.id in latest else None,
                "message_count": counts.get(order.id, 0),
            }
            for order in orders
        ],
        "total": total,
        "limit": limit,
        "offset": offset,
        "summary": summary,
    }


@router.get("/orders")
@router.get("/inbox")
def orders(
    project_id: UUID,
    search: str = Query("", max_length=100),
    status: str = Query("", max_length=30),
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    sort: str = Query("created_at", max_length=20),
    direction: str = Query("desc", max_length=4),
    db: Session = Db,
):
    return page_orders(db, project_id, search, status, limit, offset, sort, direction)


# SEKSJON: To innganger til samme lagring: eldre produktordre og direkte nettsideavtale.
@router.post("/orders", status_code=201)
def create_order(project_id: UUID, body: OrderCreate, db: Session = Db):
    return persist_order(project_id, body, db)


@router.post("/agreements", status_code=201)
def create_agreement(project_id: UUID, body: AgreementCreate, db: Session = Db):
    return persist_order(project_id, body, db)


# Direkte avtaler registrerer avtalte beløp og bekreftelse atomisk. Produktordre henter katalogpris.
def persist_order(project_id, body, db):
    project = write_project(db, project_id)
    uid = db.info["user_id"]
    digest = request_digest(body)
    db.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"),
        {"key": f"order:{project_id}:{uid}:{body.idempotency_key}"},
    )
    existing = db.scalar(
        select(Order).where(
            Order.project_id == project_id,
            Order.seller_id == uid,
            Order.idempotency_key == body.idempotency_key,
        )
    )
    if existing:
        if existing.request_digest != digest:
            raise HTTPException(409, "Nøkkelen er brukt til en annen ordre")
        return order_payload(db, existing)
    lead = lead_for(db, project_id, body.lead_id)
    if lead.blocked or lead.review_required:
        raise HTTPException(409, "Kundekortet må godkjennes før du kan opprette tilbud")
    direct = isinstance(body, AgreementCreate)
    if direct:
        items = [
            {
                "product_id": None,
                "name": body.description
                if interval == "one_time"
                else "Månedlig drift og vedlikehold",
                "sku": "",
                "quantity": 1,
                "unit_price_ore": amount,
                "line_total_ore": amount,
                "billing_interval": interval,
                "price_includes_vat": body.price_includes_vat,
                "kind": "agreement",
            }
            for interval, amount in (
                ("one_time", body.price_ore),
                ("monthly", body.monthly_price_ore),
            )
            if amount
        ]
    else:
        items = snapshot_items(db, project_id, body.items, body.payment_months)
    validate_installments(items, body.payment_months)
    order = Order(
        project_id=project.id,
        partner_id=project.partner_id,
        lead_id=lead.id,
        seller_id=uid,
        items=items,
        payment_months=body.payment_months,
        total_ore=sum(item["line_total_ore"] for item in items),
        note=body.note,
        due_at=body.due_at,
        idempotency_key=body.idempotency_key,
        request_digest=digest,
    )
    db.add(order)
    db.flush()
    audit(db, project, "order.created", order.id)
    if direct:
        # A seller's account of the conversation is evidence for review, not a signature.
        db.add(
            OrderMessage(
                project_id=project.id,
                partner_id=project.partner_id,
                order_id=order.id,
                created_by=uid,
                direction="internal",
                source="workflow",
                body="Avtaleforslag registrert til lederkontroll",
                evidence=body.evidence,
                occurred_at=now(),
                idempotency_key=uuid4(),
                request_digest=digest,
            )
        )
        db.flush()
        audit(db, project, "agreement.review_requested", order.id)
    return order_payload(db, order, lead)


def validate_installments(items, months):
    """Only a finite one-time purchase can be split, with at least one øre per payment."""
    principal = sum(i["line_total_ore"] for i in items if i["billing_interval"] == "one_time")
    if months > 1 and principal < months:
        raise HTTPException(422, "Delbetaling krever et engangsbeløp med minst ett øre per avdrag")


@router.get("/orders/{order_id}")
def order_detail(project_id: UUID, order_id: UUID, db: Session = Db):
    order = order_for(db, project_id, order_id)
    messages = list(
        db.scalars(
            select(OrderMessage)
            .where(OrderMessage.order_id == order.id)
            .order_by(OrderMessage.created_at.desc(), OrderMessage.id.desc())
            .limit(201)
        )
    )
    return {
        **order_payload(db, order),
        "messages": [message_payload(m) for m in reversed(messages[:200])],
        "earlier_messages": len(messages) > 200,
    }


# SEKSJON: Endring med versjonskontroll. En gammel skjerm skal ikke overskrive nyere data.
@router.patch("/orders/{order_id}")
def update_order(project_id: UUID, order_id: UUID, body: OrderPatch, db: Session = Db):
    project = write_project(db, project_id)
    order = order_for(db, project_id, order_id, lock=True)
    if order.version != body.version:
        raise HTTPException(409, "Ordren er endret. Last inn på nytt før du lagrer.")
    if order.status in {"completed", "cancelled"}:
        raise HTTPException(409, "En avsluttet ordre kan ikke redigeres")
    if order.status != "draft" and body.items is not None:
        raise HTTPException(
            409, "Prisene er låst. Opprett et nytt tilbud for å endre ordrelinjene."
        )
    if body.items is not None:
        updated_items = snapshot_items(db, project_id, body.items, order.payment_months)
        validate_installments(updated_items, order.payment_months)
        if updated_items != order.items:
            order.items = updated_items
            order.total_ore = sum(item["line_total_ore"] for item in order.items)
            order.reviewed_by = order.reviewed_at = order.review_note = None
    for field in {"note", "due_at"} & body.model_fields_set:
        setattr(order, field, getattr(body, field))
    order.version += 1
    order.updated_at = now()
    db.flush()
    audit(db, project, "order.updated", order.id, {"version": order.version})
    return order_payload(db, order)


@router.post("/orders/{order_id}/transition")
def transition_order(project_id: UUID, order_id: UUID, body: OrderTransition, db: Session = Db):
    project = write_project(db, project_id)
    order = order_for(db, project_id, order_id, lock=True)
    if order.version != body.version:
        raise HTTPException(409, "Ordren er endret. Last inn på nytt før du endrer status.")
    if body.status not in TRANSITIONS[order.status]:
        raise HTTPException(409, "Denne statusendringen er ikke tillatt")
    if order.review_required and body.status != "cancelled":
        if not order.reviewed_at:
            raise HTTPException(409, "Lederen må gjennomgå bestillingen først")
        if body.status in {"customer_confirmed", "completed"}:
            raise HTTPException(
                409, "Kundesignering er ikke koblet til. Lederkontroll er ikke kundens signatur."
            )
    before = order.status
    order.status, order.updated_at = body.status, now()
    order.version += 1
    timestamp = {
        "offered": "offered_at",
        "customer_confirmed": "confirmed_at",
        "completed": "completed_at",
    }.get(body.status)
    if timestamp:
        setattr(order, timestamp, order.updated_at)
    db.add(
        OrderMessage(
            project_id=project.id,
            partner_id=project.partner_id,
            order_id=order.id,
            created_by=db.info["user_id"],
            direction="internal",
            body=f"Status: {before} → {body.status}",
            evidence=body.evidence,
            source="workflow",
            occurred_at=order.updated_at,
            idempotency_key=uuid4(),
            request_digest=request_digest(body),
        )
    )
    db.flush()
    audit(
        db,
        project,
        "order.status_changed",
        order.id,
        {"from": before, "to": body.status, "version": order.version},
    )
    return order_payload(db, order)


@router.post("/orders/{order_id}/review")
def review_order(project_id: UUID, order_id: UUID, body: OrderTransition, db: Session = Db):
    """Internal approval only. Never marks the customer as signed or the sale as won."""
    project = write_project(db, project_id, MANAGERS)
    order = order_for(db, project_id, order_id, lock=True)
    if order.version != body.version or order.status != "draft" or body.status != "draft":
        raise HTTPException(409, "Oppdater ordren og velg et åpent utkast for lederkontroll")
    order.reviewed_by, order.reviewed_at, order.review_note = (
        db.info["user_id"],
        now(),
        body.evidence,
    )
    order.version += 1
    order.updated_at = now()
    db.add(
        OrderMessage(
            project_id=project.id,
            partner_id=project.partner_id,
            order_id=order.id,
            created_by=db.info["user_id"],
            direction="internal",
            source="workflow",
            body="Lederkontroll godkjent – kundesignering gjenstår",
            evidence=body.evidence,
            occurred_at=now(),
            idempotency_key=uuid4(),
            request_digest=request_digest(body),
        )
    )
    db.flush()
    audit(db, project, "order.reviewed", order.id, {"version": order.version})
    return order_payload(db, order)


# SEKSJON: Manuell dialogjournal. Lagring er ikke utsending eller leveringsbekreftelse.
@router.get("/orders/{order_id}/messages")
def messages(
    project_id: UUID,
    order_id: UUID,
    limit: int = Query(100, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Db,
):
    order_for(db, project_id, order_id)
    query = select(OrderMessage).where(OrderMessage.order_id == order_id)
    total = db.scalar(select(func.count()).select_from(query.subquery()))
    rows = db.scalars(
        query.order_by(OrderMessage.created_at.desc(), OrderMessage.id.desc())
        .offset(offset)
        .limit(limit)
    )
    return {
        "items": [message_payload(m) for m in rows],
        "total": total,
        "limit": limit,
        "offset": offset,
    }


@router.post("/orders/{order_id}/messages", status_code=201)
def add_message(project_id: UUID, order_id: UUID, body: MessageCreate, db: Session = Db):
    project = write_project(db, project_id)
    order = order_for(db, project_id, order_id, lock=True)
    uid, digest = db.info["user_id"], request_digest(body)
    existing = db.scalar(
        select(OrderMessage).where(
            OrderMessage.order_id == order.id,
            OrderMessage.created_by == uid,
            OrderMessage.idempotency_key == body.idempotency_key,
        )
    )
    if existing:
        if existing.request_digest != digest:
            raise HTTPException(409, "Nøkkelen er brukt til en annen melding")
        return message_payload(existing)
    stamp = body.occurred_at or now()
    if stamp > now():
        raise HTTPException(422, "En registrert melding kan ikke ligge i fremtiden")
    message = OrderMessage(
        project_id=project.id,
        partner_id=project.partner_id,
        order_id=order.id,
        created_by=uid,
        direction=body.direction,
        body=body.body,
        evidence=body.evidence,
        occurred_at=stamp,
        idempotency_key=body.idempotency_key,
        request_digest=digest,
    )
    db.add(message)
    db.flush()
    audit(
        db,
        project,
        "order.message_recorded",
        order.id,
        {"message_id": str(message.id), "direction": body.direction},
    )
    return message_payload(message)
