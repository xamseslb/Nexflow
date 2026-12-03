# Persistente ordre/avtaler og journalmeldinger med prosjekt- og partneravgrensning.
# Prislinjer lagres som et historisk øyeblikksbilde; se commerce.py for overganger.

"""Project-scoped orders and an append-only journal of manually recorded messages.

An order is distinct from an approved sale. It does not bypass the existing
reservation, commission, written-confirmation or sale-approval workflows.
"""

from datetime import datetime
from uuid import UUID

from sqlalchemy import (
    Boolean,
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKeyConstraint,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column

from .models import Base, Record, Scoped, lead_fk, scope_constraints


class Order(Record, Scoped, Base):
    __tablename__ = "orders"
    __table_args__ = scope_constraints(
        lead_fk(),
        ForeignKeyConstraint(
            ["project_id", "seller_id"], ["hub.memberships.project_id", "hub.memberships.user_id"]
        ),
        UniqueConstraint("project_id", "seller_id", "idempotency_key"),
        CheckConstraint(
            "status IN ('draft','offered','customer_confirmed','completed','cancelled')"
        ),
        CheckConstraint("total_ore > 0 AND total_ore <= 5000000000000"),
        CheckConstraint("version > 0"),
        CheckConstraint(
            "jsonb_typeof(items) = 'array' AND jsonb_array_length(items) BETWEEN 1 AND 50"
        ),
    )
    lead_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True))
    seller_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True))
    status: Mapped[str] = mapped_column(String(30), default="draft")
    # Trusted product snapshots, calculated on the API. They freeze when offered.
    items: Mapped[list] = mapped_column(JSONB)
    total_ore: Mapped[int] = mapped_column(BigInteger)
    payment_months: Mapped[int] = mapped_column(Integer, server_default="1")
    note: Mapped[str] = mapped_column(Text, default="")
    due_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    offered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    version: Mapped[int] = mapped_column(Integer, default=1)
    idempotency_key: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True))
    request_digest: Mapped[str] = mapped_column(String(64))
    review_required: Mapped[bool] = mapped_column(Boolean, server_default="true")
    reviewed_by: Mapped[UUID | None] = mapped_column(PGUUID(as_uuid=True))
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    review_note: Mapped[str | None] = mapped_column(String(4000))


class OrderMessage(Record, Scoped, Base):
    __tablename__ = "order_messages"
    __table_args__ = scope_constraints(
        ForeignKeyConstraint(
            ["order_id", "project_id", "partner_id"],
            ["hub.orders.id", "hub.orders.project_id", "hub.orders.partner_id"],
        ),
        ForeignKeyConstraint(
            ["project_id", "created_by"], ["hub.memberships.project_id", "hub.memberships.user_id"]
        ),
        UniqueConstraint("order_id", "created_by", "idempotency_key"),
        CheckConstraint("direction IN ('internal','inbound','outbound')"),
        CheckConstraint("source IN ('manual','workflow')"),
        CheckConstraint("length(trim(body)) > 0"),
        CheckConstraint("direction = 'internal' OR length(trim(evidence)) >= 3"),
    )
    order_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), index=True)
    created_by: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True))
    direction: Mapped[str] = mapped_column(String(20))
    body: Mapped[str] = mapped_column(Text)
    evidence: Mapped[str] = mapped_column(Text, default="")
    source: Mapped[str] = mapped_column(String(20), default="manual")
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    idempotency_key: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True))
    request_digest: Mapped[str] = mapped_column(String(64))
