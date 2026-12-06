# Inndata for katalog, eldre ordre og produktfrie nettsideavtaler.
# Validering av felter er adskilt fra tilgangs- og statusreglene i commerce.py.

"""Catalog prices are server-controlled; direct agreements record negotiated amounts."""

from typing import Literal
from uuid import UUID

from pydantic import StrictInt, AwareDatetime, Field, model_validator, field_validator

from .schemas import Input

BillingInterval = Literal["one_time", "monthly", "yearly"]
OrderStatus = Literal["draft", "offered", "customer_confirmed", "completed", "cancelled"]


class CatalogCreate(Input):
    name: str = Field(min_length=1, max_length=200)
    price_ore: int = Field(gt=0, le=1_000_000_000, strict=True)
    sku: str = Field(default="", max_length=80)
    description: str = Field(default="", max_length=4000)
    category: str = Field(default="", max_length=100)
    billing_interval: BillingInterval = "one_time"
    price_includes_vat: bool = True
    active: bool = True
    is_package: bool = False
    maintenance_price_ore: int = Field(default=0, ge=0, le=1_000_000_000, strict=True)
    payment_terms: list[StrictInt] = Field(
        default_factory=lambda: [1, 6, 12, 24], min_length=1, max_length=4
    )
    hub_bps: int = Field(default=0, ge=0, le=10000, strict=True)
    seller_bps: int = Field(default=0, ge=0, le=10000, strict=True)

    @model_validator(mode="after")
    def valid_allocation(self):
        if self.is_package and self.billing_interval != "one_time":
            raise ValueError("Pakkeprisen må være hele kjøpesummen")
        if not self.is_package and self.maintenance_price_ore:
            raise ValueError("Vedlikeholdspris gjelder nettsidepakker")
        if (
            1 not in self.payment_terms
            or any(type(t) is not int or t not in (1, 6, 12, 24) for t in self.payment_terms)
            or len(set(self.payment_terms)) != len(self.payment_terms)
        ):
            raise ValueError("Velg full betaling og eventuelt 6, 12 eller 24 måneder")
        self.payment_terms = sorted(self.payment_terms)
        if self.hub_bps + self.seller_bps > 10000:
            raise ValueError("Samlet provisjonsandel kan ikke overstige 100 prosent")
        return self


class CatalogPatch(Input):
    expected_version: int = Field(gt=0)
    name: str | None = Field(default=None, min_length=1, max_length=200)
    price_ore: int | None = Field(default=None, gt=0, le=1_000_000_000, strict=True)
    sku: str | None = Field(default=None, max_length=80)
    description: str | None = Field(default=None, max_length=4000)
    category: str | None = Field(default=None, max_length=100)
    billing_interval: BillingInterval | None = None
    price_includes_vat: bool | None = None
    active: bool | None = None
    is_package: bool | None = None
    maintenance_price_ore: int | None = Field(default=None, ge=0, le=1_000_000_000, strict=True)
    payment_terms: list[StrictInt] | None = Field(default=None, min_length=1, max_length=4)
    hub_bps: int | None = Field(default=None, ge=0, le=10000, strict=True)
    seller_bps: int | None = Field(default=None, ge=0, le=10000, strict=True)

    @model_validator(mode="after")
    def no_explicit_null(self):
        if any(getattr(self, field) is None for field in self.model_fields_set):
            raise ValueError("Produktfelter kan ikke settes til null")
        return self


class OrderItemInput(Input):
    product_id: UUID
    quantity: int = Field(default=1, ge=1, le=100, strict=True)
    discount_percent: int = Field(default=0, ge=0, le=99, strict=True)
    discount_reason: str = Field(default="", max_length=300)

    @field_validator("discount_percent")
    @classmethod
    def valid_discount(cls, value):
        if 0 < value < 5:
            raise ValueError("Velg ingen rabatt eller en hel prosent fra 5 til 99")
        return value


class PaymentInput(Input):
    # 1 means payment in full. Recurring services never become installments.
    payment_months: int = Field(default=1, strict=True)

    @field_validator("payment_months")
    @classmethod
    def valid_payment_months(cls, value):
        if value not in (1, 6, 12, 24):
            raise ValueError("Velg engangsbetaling eller 6, 12 eller 24 måneder")
        return value


class OrderCreate(PaymentInput):
    lead_id: UUID
    items: list[OrderItemInput] = Field(min_length=1, max_length=50)
    note: str = Field(default="", max_length=4000)
    due_at: AwareDatetime | None = None
    idempotency_key: UUID


class AgreementCreate(PaymentInput):
    """A customer-specific website agreement, independent of the product catalog."""

    lead_id: UUID
    description: str = Field(min_length=3, max_length=1000)
    price_ore: int = Field(gt=0, le=1_000_000_000, strict=True)
    monthly_price_ore: int = Field(default=0, ge=0, le=1_000_000_000, strict=True)
    price_includes_vat: bool
    evidence: str = Field(min_length=3, max_length=4000)
    note: str = Field(default="", max_length=4000)
    due_at: AwareDatetime | None = None
    idempotency_key: UUID


class OrderPatch(Input):
    version: int = Field(gt=0)
    items: list[OrderItemInput] | None = Field(default=None, min_length=1, max_length=50)
    note: str | None = Field(default=None, max_length=4000)
    due_at: AwareDatetime | None = None

    @model_validator(mode="after")
    def no_null_content(self):
        if any(getattr(self, key) is None for key in self.model_fields_set & {"items", "note"}):
            raise ValueError("Ordrelinjer og notat kan ikke settes til null")
        return self


class OrderTransition(Input):
    version: int = Field(gt=0)
    status: OrderStatus
    evidence: str = Field(min_length=3, max_length=4000)


class MessageCreate(Input):
    direction: Literal["internal", "inbound", "outbound"]
    body: str = Field(min_length=1, max_length=8000)
    evidence: str = Field(default="", max_length=4000)
    occurred_at: AwareDatetime | None = None
    idempotency_key: UUID

    @model_validator(mode="after")
    def external_evidence(self):
        if self.direction != "internal" and len(self.evidence) < 3:
            raise ValueError("Oppgi hvor den eksterne meldingen eller kundesvaret er dokumentert")
        return self
