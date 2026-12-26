"""Manual bKash / Nagad Send Money payment workflow and admin moderation."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import AppError
from app.models import (
    AccessTier,
    BillingPlan,
    Exam,
    PaymentMethod,
    PaymentRequest,
    PaymentStatus,
    Plan,
    User,
)
from app.schemas.payment import (
    AdminExamItemOut,
    AdminPaymentListOut,
    AdminPaymentRequestOut,
    PaymentConfigOut,
    PaymentMethodConfigOut,
    PaymentPlanOut,
    PaymentRequestOut,
    SubmitPaymentRequest,
)
from app.services.content import exam_chronological_order


@dataclass(frozen=True)
class PlanSpec:
    id: BillingPlan
    name: str
    price_bdt: int
    duration_days: int
    duration_months: int
    badge: str | None = None


PLAN_SPECS: dict[BillingPlan, PlanSpec] = {
    BillingPlan.quarterly: PlanSpec(
        id=BillingPlan.quarterly,
        name="Premium 3 months",
        price_bdt=799,
        duration_days=90,
        duration_months=3,
    ),
    BillingPlan.halfyear: PlanSpec(
        id=BillingPlan.halfyear,
        name="Premium 6 months",
        price_bdt=1499,
        duration_days=180,
        duration_months=6,
        badge="Best value",
    ),
}


def extended_expiry(user: User, days: int, now: datetime) -> datetime:
    """`days` more of Premium, counted from the current expiry when it is still active."""
    active_until = user.plan_renews_at if user.plan == Plan.premium else None
    base = active_until if active_until is not None and active_until > now else now
    return base + timedelta(days=days)


def get_payment_config() -> PaymentConfigOut:
    s = get_settings()
    bkash_num = s.bkash_number.strip()
    nagad_num = s.nagad_number.strip()
    return PaymentConfigOut(
        plans=[
            PaymentPlanOut(
                id=p.id,
                name=p.name,
                price_bdt=p.price_bdt,
                duration_days=p.duration_days,
                duration_months=p.duration_months,
                badge=p.badge,
            )
            for p in PLAN_SPECS.values()
        ],
        methods=[
            PaymentMethodConfigOut(
                method=PaymentMethod.bkash,
                label="bKash",
                number=bkash_num,
                account_type=s.bkash_account_type.strip() or "Personal",
                enabled=bool(bkash_num),
            ),
            PaymentMethodConfigOut(
                method=PaymentMethod.nagad,
                label="Nagad",
                number=nagad_num,
                account_type=s.nagad_account_type.strip() or "Personal",
                enabled=bool(nagad_num),
            ),
        ],
    )


async def list_user_payments(db: AsyncSession, user: User) -> list[PaymentRequestOut]:
    stmt = (
        select(PaymentRequest)
        .where(PaymentRequest.user_id == user.id)
        .order_by(PaymentRequest.created_at.desc())
        .limit(20)
    )
    rows = list((await db.execute(stmt)).scalars().all())
    return [PaymentRequestOut.model_validate(r) for r in rows]


async def submit_payment_request(
    db: AsyncSession, user: User, body: SubmitPaymentRequest
) -> PaymentRequestOut:
    spec = PLAN_SPECS[body.plan]
    settings = get_settings()

    if settings.is_production:
        configured_num = (
            settings.bkash_number.strip()
            if body.method == PaymentMethod.bkash
            else settings.nagad_number.strip()
        )
        if not configured_num:
            raise AppError(
                503,
                "payment_method_unavailable",
                f"{body.method.value.title()} payment is not available right now.",
            )

    if body.amount_bdt < spec.price_bdt:
        raise AppError(
            400,
            "amount_too_low",
            f"The {spec.name} plan costs ৳{spec.price_bdt:,}. Please enter the full amount sent.",
        )

    existing_pending = (
        await db.execute(
            select(PaymentRequest.id).where(
                PaymentRequest.user_id == user.id,
                PaymentRequest.status == PaymentStatus.pending,
            )
        )
    ).scalar_one_or_none()
    if existing_pending is not None:
        raise AppError(
            409,
            "pending_payment_exists",
            "You already have a payment awaiting verification. Please wait for our review.",
        )

    existing_trx = (
        await db.execute(
            select(PaymentRequest.id).where(
                func.upper(PaymentRequest.transaction_id) == body.transaction_id.upper(),
                PaymentRequest.status.in_([PaymentStatus.pending, PaymentStatus.approved]),
            )
        )
    ).scalar_one_or_none()
    if existing_trx is not None:
        raise AppError(
            409,
            "duplicate_transaction_id",
            "This transaction ID has already been submitted.",
        )

    req = PaymentRequest(
        user_id=user.id,
        plan=body.plan,
        method=body.method,
        expected_amount_bdt=spec.price_bdt,
        amount_bdt=body.amount_bdt,
        sender_phone=body.sender_phone,
        transaction_id=body.transaction_id,
        status=PaymentStatus.pending,
    )
    db.add(req)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise AppError(
            409,
            "duplicate_transaction_id",
            "This transaction ID has already been submitted.",
        ) from exc
    await db.refresh(req)
    return PaymentRequestOut.model_validate(req)


def _to_admin_payment_out(req: PaymentRequest, user: User) -> AdminPaymentRequestOut:
    return AdminPaymentRequestOut(
        id=req.id,
        plan=req.plan,
        method=req.method,
        expected_amount_bdt=req.expected_amount_bdt,
        amount_bdt=req.amount_bdt,
        sender_phone=req.sender_phone,
        transaction_id=req.transaction_id,
        status=req.status,
        review_note=req.review_note,
        reviewed_at=req.reviewed_at,
        granted_until=req.granted_until,
        created_at=req.created_at,
        user_id=user.id,
        user_name=user.name,
        user_email=user.email,
        user_plan=user.plan,
        user_plan_renews_at=user.plan_renews_at,
    )


async def list_admin_payments(
    db: AsyncSession,
    *,
    status_filter: PaymentStatus | None = None,
    limit: int = 50,
    offset: int = 0,
) -> AdminPaymentListOut:
    counts_rows = (
        await db.execute(
            select(PaymentRequest.status, func.count(PaymentRequest.id)).group_by(
                PaymentRequest.status
            )
        )
    ).all()
    counts = {row[0]: int(row[1]) for row in counts_rows}

    stmt = (
        select(PaymentRequest, User)
        .join(User, PaymentRequest.user_id == User.id)
        .order_by(PaymentRequest.created_at.desc())
    )
    count_stmt = select(func.count(PaymentRequest.id))
    if status_filter is not None:
        stmt = stmt.where(PaymentRequest.status == status_filter)
        count_stmt = count_stmt.where(PaymentRequest.status == status_filter)

    total = int((await db.execute(count_stmt)).scalar_one())
    rows = (await db.execute(stmt.limit(limit).offset(offset))).all()
    return AdminPaymentListOut(
        items=[_to_admin_payment_out(req, user) for req, user in rows],
        total=total,
        pending_count=counts.get(PaymentStatus.pending, 0),
        approved_count=counts.get(PaymentStatus.approved, 0),
        rejected_count=counts.get(PaymentStatus.rejected, 0),
    )


async def approve_payment_request(
    db: AsyncSession,
    *,
    payment_id: uuid.UUID,
    admin: User,
    review_note: str | None = None,
) -> AdminPaymentRequestOut:
    req = await db.get(PaymentRequest, payment_id)
    if req is None:
        raise AppError(404, "payment_not_found", "Payment request not found.")
    if req.status != PaymentStatus.pending:
        raise AppError(
            409,
            "payment_already_reviewed",
            f"This payment request has already been {req.status.value}.",
        )

    user = await db.get(User, req.user_id)
    if user is None:
        raise AppError(404, "user_not_found", "User account no longer exists.")

    now = datetime.now(UTC)
    spec = PLAN_SPECS[req.plan]
    # Lifetime Premium (no expiry) stays lifetime; an active subscription is extended.
    new_expiry = (
        None
        if user.plan == Plan.premium and user.plan_renews_at is None
        else extended_expiry(user, spec.duration_days, now)
    )

    user.plan = Plan.premium
    user.plan_renews_at = new_expiry

    req.status = PaymentStatus.approved
    req.reviewed_by_id = admin.id
    req.reviewed_at = now
    req.review_note = review_note
    req.granted_until = new_expiry

    await db.commit()
    await db.refresh(req)
    await db.refresh(user)
    return _to_admin_payment_out(req, user)


async def reject_payment_request(
    db: AsyncSession,
    *,
    payment_id: uuid.UUID,
    admin: User,
    review_note: str | None = None,
) -> AdminPaymentRequestOut:
    req = await db.get(PaymentRequest, payment_id)
    if req is None:
        raise AppError(404, "payment_not_found", "Payment request not found.")
    if req.status != PaymentStatus.pending:
        raise AppError(
            409,
            "payment_already_reviewed",
            f"This payment request has already been {req.status.value}.",
        )

    user = await db.get(User, req.user_id)
    if user is None:
        raise AppError(404, "user_not_found", "User account no longer exists.")

    req.status = PaymentStatus.rejected
    req.reviewed_by_id = admin.id
    req.reviewed_at = datetime.now(UTC)
    req.review_note = review_note

    await db.commit()
    await db.refresh(req)
    await db.refresh(user)
    return _to_admin_payment_out(req, user)


async def list_admin_exams(db: AsyncSession) -> list[AdminExamItemOut]:
    stmt = select(Exam).order_by(Exam.program.asc(), *exam_chronological_order())
    exams = list((await db.execute(stmt)).scalars().all())
    return [AdminExamItemOut.model_validate(e) for e in exams]


async def update_exam_access(
    db: AsyncSession, *, exam_id: uuid.UUID, access: AccessTier
) -> AdminExamItemOut:
    exam = await db.get(Exam, exam_id)
    if exam is None:
        raise AppError(404, "exam_not_found", "Exam not found.")
    exam.access = access
    await db.commit()
    await db.refresh(exam)
    return AdminExamItemOut.model_validate(exam)
