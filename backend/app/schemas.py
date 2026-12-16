# Validering av innkommende data for leads, samtaler, salg, møter og oppfølging.
# Ordre/avtaler har egne kontrakter i commerce_schemas.py.

from typing import Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class LeadCreate(Input):
    company: str = Field(min_length=1, max_length=200)
    contact: str = Field(default="", max_length=200)
    phone: str = Field(pattern=r"^\+[1-9]\d{7,14}$")
    org_number: str | None = Field(default=None, pattern=r"^\d{9}$")
    kind: Literal["b2b", "b2c"] = "b2b"
    industry: str = Field(default="", max_length=120)
    city: str = Field(default="", max_length=100)
    source: str = Field(default="manual", max_length=200)


class ImportLeads(Input):
    rows: list[LeadCreate] = Field(min_length=1, max_length=500)


class CallResult(Input):
    outcome: Literal["answered", "no_answer", "callback", "meeting", "sale", "declined"]
    note: str = Field(default="", max_length=4000)
    callback_at: AwareDatetime | None = None
    talk_seconds: int | None = Field(default=None, ge=0, le=28800, strict=True)
    decline_reason: (
        Literal["no_need", "price", "existing_supplier", "timing", "other", "do_not_contact"] | None
    ) = None

    @model_validator(mode="after")
    def reason_matches_outcome(self):
        if self.outcome == "no_answer" and self.talk_seconds not in (None, 0):
            raise ValueError("Ikke svar kan ikke ha målt samtaletid")
        if self.decline_reason is not None and self.outcome != "declined":
            raise ValueError("Avslagsårsak krever utfall nei")
        if self.callback_at and not (
            self.outcome == "callback"
            or (self.outcome == "declined" and self.decline_reason == "timing")
        ):
            raise ValueError("Ny dato krever oppringing eller feil tidspunkt")
        if self.decline_reason == "do_not_contact" and len(self.note) < 3:
            raise ValueError("Dokumenter kundens ønske om ikke å bli kontaktet")
        return self


class SaleCreate(Input):
    lead_id: UUID
    product_id: UUID
    idempotency_key: UUID


class MeetingCreate(Input):
    lead_id: UUID
    closer_id: UUID
    starts_at: AwareDatetime
    ends_at: AwareDatetime
    qualification: dict[str, str] = Field(max_length=20)


class MoveAssignment(Input):
    user_id: UUID
    target_project_id: UUID


class FollowUpCreate(Input):
    assignee_id: UUID | None = None
    lead_id: UUID
    title: str = Field(min_length=1, max_length=200)
    note: str = Field(default="", max_length=4000)
    due_at: AwareDatetime
    idempotency_key: UUID


class FollowUpUpdate(Input):
    status: Literal["done", "cancelled"] | None = None
    due_at: AwareDatetime | None = None

    @model_validator(mode="after")
    def require_one_change(self):
        if (self.status is None) == (self.due_at is None):
            raise ValueError("Velg enten ny frist eller avslutning av oppgaven")
        return self


class FollowUpAssignment(Input):
    assignee_id: UUID
