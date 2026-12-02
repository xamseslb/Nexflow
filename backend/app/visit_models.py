"""Visit plans share project isolation and lead visibility with the rest of CRM."""

from datetime import datetime
from uuid import UUID

from sqlalchemy import Boolean, DateTime, ForeignKeyConstraint, Integer, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB, UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column

from .models import Base, Record, Scoped, lead_fk, scope_constraints


class VisitRoute(Record, Scoped, Base):
    __tablename__ = "visit_routes"
    __table_args__ = scope_constraints(
        UniqueConstraint("project_id", "created_by", "idempotency_key"),
        ForeignKeyConstraint(
            ["project_id", "assignee_id"], ["hub.memberships.project_id", "hub.memberships.user_id"]
        ),
        ForeignKeyConstraint(
            ["project_id", "created_by"], ["hub.memberships.project_id", "hub.memberships.user_id"]
        ),
    )
    name: Mapped[str] = mapped_column(String(100))
    city: Mapped[str] = mapped_column(String(100))
    mode: Mapped[str] = mapped_column(String(10))
    note: Mapped[str] = mapped_column(String(2000), default="")
    assignee_id: Mapped[UUID | None] = mapped_column(PGUUID(as_uuid=True))
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    revision: Mapped[int] = mapped_column(Integer, default=1)
    created_by: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True))
    idempotency_key: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True))
    initial_request: Mapped[dict] = mapped_column(JSONB)


class VisitStop(Record, Scoped, Base):
    __tablename__ = "visit_stops"
    __table_args__ = scope_constraints(
        lead_fk(),
        ForeignKeyConstraint(
            ["route_id", "project_id", "partner_id"],
            ["hub.visit_routes.id", "hub.visit_routes.project_id", "hub.visit_routes.partner_id"],
        ),
        UniqueConstraint("route_id", "position"),
        UniqueConstraint("route_id", "lead_id"),
    )
    route_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True))
    lead_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True))
    position: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(10), default="pending")
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
