"""Independent service handoffs. A referral never transfers ownership of a call list."""

from datetime import datetime
from uuid import UUID
from sqlalchemy import DateTime, ForeignKeyConstraint, Integer, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB, UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column
from .models import Base, Record, Scoped, lead_fk, scope_constraints


class SpecialistRequest(Record, Scoped, Base):
    __tablename__ = "specialist_requests"
    __table_args__ = scope_constraints(
        lead_fk(),
        ForeignKeyConstraint(
            ["project_id", "created_by"], ["hub.memberships.project_id", "hub.memberships.user_id"]
        ),
        ForeignKeyConstraint(
            ["project_id", "assignee_id"], ["hub.memberships.project_id", "hub.memberships.user_id"]
        ),
        ForeignKeyConstraint(
            ["service_id", "project_id", "partner_id"],
            ["hub.products.id", "hub.products.project_id", "hub.products.partner_id"],
        ),
        UniqueConstraint("project_id", "created_by", "idempotency_key"),
    )
    lead_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True))
    service_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True))
    created_by: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True))
    assignee_id: Mapped[UUID | None] = mapped_column(PGUUID(as_uuid=True))
    service_name: Mapped[str] = mapped_column(String(200))
    # Minimal handoff context, intentionally not the full private lead/call history.
    customer: Mapped[dict] = mapped_column(JSONB)
    need: Mapped[str] = mapped_column(String(2000))
    question: Mapped[str] = mapped_column(String(1000))
    preferred_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    preferred_note: Mapped[str] = mapped_column(String(500))
    status: Mapped[str] = mapped_column(String(20), default="pending")
    resolution: Mapped[str] = mapped_column(String(2000), default="")
    version: Mapped[int] = mapped_column(Integer, default=1)
    idempotency_key: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True))
    request_digest: Mapped[str] = mapped_column(String(64))
