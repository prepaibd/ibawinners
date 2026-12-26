import re
import uuid
from datetime import datetime
from typing import Literal

from pydantic import Field, field_validator

from app.models import AccessTier, BillingPlan, PaymentMethod, PaymentStatus, Plan, Program
from app.schemas.base import CamelModel

_BD_PHONE_RE = re.compile(r"^01[3-9]\d{8}$")
_TRX_RE = re.compile(r"^[A-Z0-9-]{6,40}$")


class PaymentPlanOut(CamelModel):
    id: BillingPlan
    name: str
    price_bdt: int
    duration_days: int
    duration_months: int
    badge: str | None = None


class PaymentMethodConfigOut(CamelModel):
    method: PaymentMethod
    label: str
    number: str
    account_type: str
    enabled: bool


class PaymentConfigOut(CamelModel):
    currency: Literal["BDT"] = "BDT"
    plans: list[PaymentPlanOut]
    methods: list[PaymentMethodConfigOut]


class SubmitPaymentRequest(CamelModel):
    plan: BillingPlan
    method: PaymentMethod
    amount_bdt: int = Field(ge=1, le=50000)
    sender_phone: str = Field(min_length=11, max_length=20)
    transaction_id: str = Field(min_length=6, max_length=40)

    @field_validator("sender_phone")
    @classmethod
    def _normalize_phone(cls, v: str) -> str:
        cleaned = re.sub(r"[\s\-()]+", "", v.strip())
        if cleaned.startswith("+88"):
            cleaned = cleaned[3:]
        elif cleaned.startswith("88") and len(cleaned) == 13:
            cleaned = cleaned[2:]
        if not _BD_PHONE_RE.match(cleaned):
            raise ValueError("Enter a valid 11-digit Bangladesh mobile number (e.g. 017XXXXXXXX).")
        return cleaned

    @field_validator("transaction_id")
    @classmethod
    def _normalize_trx(cls, v: str) -> str:
        cleaned = re.sub(r"\s+", "", v.strip()).upper()
        if not _TRX_RE.match(cleaned):
            raise ValueError(
                "Transaction ID must be 6–40 letters or digits (no spaces or symbols)."
            )
        return cleaned


class PaymentRequestOut(CamelModel):
    id: uuid.UUID
    plan: BillingPlan
    method: PaymentMethod
    expected_amount_bdt: int
    amount_bdt: int
    sender_phone: str
    transaction_id: str
    status: PaymentStatus
    review_note: str | None = None
    reviewed_at: datetime | None = None
    granted_until: datetime | None = None
    created_at: datetime


class AdminPaymentRequestOut(PaymentRequestOut):
    user_id: uuid.UUID
    user_name: str
    user_email: str
    user_plan: Plan
    user_plan_renews_at: datetime | None = None


class AdminPaymentListOut(CamelModel):
    items: list[AdminPaymentRequestOut]
    total: int
    pending_count: int
    approved_count: int
    rejected_count: int


class ReviewPaymentRequest(CamelModel):
    review_note: str | None = Field(default=None, max_length=300)

    @field_validator("review_note")
    @classmethod
    def _clean_note(cls, v: str | None) -> str | None:
        if v is None:
            return None
        v = v.strip()
        return v or None


class AdminExamItemOut(CamelModel):
    id: uuid.UUID
    slug: str
    title: str
    program: Program
    program_name: str
    session: str
    year: int | None = None
    question_count: int
    duration_min: int
    access: AccessTier
    is_published: bool


class AdminUpdateExamAccessRequest(CamelModel):
    access: AccessTier
