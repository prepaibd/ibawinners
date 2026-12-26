import enum
import uuid
from datetime import datetime

from sqlalchemy import DateTime, Enum, ForeignKey, Index, Integer, String, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


def _enum(e: type[enum.Enum], name: str, *, create_type: bool = True) -> Enum:
    return Enum(
        e,
        name=name,
        create_type=create_type,
        values_callable=lambda x: [m.value for m in x],
    )


class BillingPlan(enum.StrEnum):
    quarterly = "quarterly"
    halfyear = "halfyear"


class PaymentMethod(enum.StrEnum):
    bkash = "bkash"
    nagad = "nagad"


class PaymentStatus(enum.StrEnum):
    pending = "pending"
    approved = "approved"
    rejected = "rejected"


class PaymentRequest(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Manual bKash / Nagad Send Money submission awaiting admin verification."""

    __tablename__ = "payment_requests"
    __table_args__ = (
        Index("ix_payment_requests_user_created", "user_id", text("created_at DESC")),
        Index("ix_payment_requests_status_created", "status", text("created_at DESC")),
        Index(
            "uq_payment_requests_active_trx",
            func.upper(text("transaction_id")),
            unique=True,
            postgresql_where=text("status IN ('pending', 'approved')"),
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    plan: Mapped[BillingPlan] = mapped_column(_enum(BillingPlan, "billing_plan"), nullable=False)
    method: Mapped[PaymentMethod] = mapped_column(
        _enum(PaymentMethod, "payment_method"), nullable=False
    )
    expected_amount_bdt: Mapped[int] = mapped_column(Integer, nullable=False)
    amount_bdt: Mapped[int] = mapped_column(Integer, nullable=False)
    sender_phone: Mapped[str] = mapped_column(String(20), nullable=False)
    transaction_id: Mapped[str] = mapped_column(String(64), nullable=False)
    status: Mapped[PaymentStatus] = mapped_column(
        _enum(PaymentStatus, "payment_status"),
        default=PaymentStatus.pending,
        server_default=PaymentStatus.pending.value,
        nullable=False,
    )
    reviewed_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    review_note: Mapped[str | None] = mapped_column(String(300), nullable=True)
    granted_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
