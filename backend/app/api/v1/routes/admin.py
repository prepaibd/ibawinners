import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Response

from app.api.deps import AdminUser, DbSession
from app.models import Difficulty, PaymentStatus, Plan, Program
from app.schemas.admin import (
    AdminCreateUserRequest,
    AdminQuestionReportListOut,
    AdminQuestionReportOut,
    AdminQuestionSaversOut,
    AdminSavedHotspotListOut,
    AdminSavedQuestionListOut,
    AdminUpdateReportRequest,
    AdminUpdateUserRequest,
    AdminUserDetailOut,
    AdminUserListOut,
)
from app.schemas.payment import (
    AdminExamItemOut,
    AdminPaymentListOut,
    AdminPaymentRequestOut,
    AdminUpdateExamAccessRequest,
    ReviewPaymentRequest,
)
from app.services import admin as admin_service
from app.services.payments import (
    approve_payment_request,
    list_admin_exams,
    list_admin_payments,
    reject_payment_request,
    update_exam_access,
)

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/payments", response_model=AdminPaymentListOut)
async def get_admin_payments(
    _admin: AdminUser,
    db: DbSession,
    status: Literal["pending", "approved", "rejected", "all"] = Query(default="pending"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
) -> AdminPaymentListOut:
    status_filter = None if status == "all" else PaymentStatus(status)
    return await list_admin_payments(db, status_filter=status_filter, limit=limit, offset=offset)


@router.post("/payments/{payment_id}/approve", response_model=AdminPaymentRequestOut)
async def post_approve_payment(
    payment_id: uuid.UUID,
    admin: AdminUser,
    db: DbSession,
    body: ReviewPaymentRequest | None = None,
) -> AdminPaymentRequestOut:
    return await approve_payment_request(
        db,
        payment_id=payment_id,
        admin=admin,
        review_note=body.review_note if body else None,
    )


@router.post("/payments/{payment_id}/reject", response_model=AdminPaymentRequestOut)
async def post_reject_payment(
    payment_id: uuid.UUID,
    admin: AdminUser,
    db: DbSession,
    body: ReviewPaymentRequest | None = None,
) -> AdminPaymentRequestOut:
    return await reject_payment_request(
        db,
        payment_id=payment_id,
        admin=admin,
        review_note=body.review_note if body else None,
    )


@router.get("/exams", response_model=list[AdminExamItemOut])
async def get_admin_exams(_admin: AdminUser, db: DbSession) -> list[AdminExamItemOut]:
    return await list_admin_exams(db)


@router.patch("/exams/{exam_id}", response_model=AdminExamItemOut)
async def patch_admin_exam(
    exam_id: uuid.UUID,
    body: AdminUpdateExamAccessRequest,
    _admin: AdminUser,
    db: DbSession,
) -> AdminExamItemOut:
    return await update_exam_access(db, exam_id=exam_id, access=body.access)


# ---------------------------------------------------------------------------
# Users
# ---------------------------------------------------------------------------

SearchQuery = Annotated[str | None, Query(max_length=200)]
Offset = Annotated[int, Query(ge=0)]
Days = Annotated[int | None, Query(ge=1, le=3650)]


def _question_filters(
    subject: str | None = Query(default=None, max_length=100),
    topic: str | None = Query(default=None, max_length=100),
    exam: str | None = Query(default=None, max_length=100),
    difficulty: Difficulty | None = None,
) -> admin_service.QuestionFilters:
    return admin_service.QuestionFilters(
        subject=subject, topic=topic, exam=exam, difficulty=difficulty
    )


QuestionFilterParams = Annotated[admin_service.QuestionFilters, Depends(_question_filters)]


@router.get("/users", response_model=AdminUserListOut)
async def get_admin_users(
    _admin: AdminUser,
    db: DbSession,
    q: SearchQuery = None,
    plan: Plan | None = None,
    status: Literal["active", "inactive"] | None = None,
    program: Program | None = None,
    sort: admin_service.UserSort = "newest",
    limit: int = Query(default=50, ge=1, le=200),
    offset: Offset = 0,
) -> AdminUserListOut:
    return await admin_service.list_admin_users(
        db,
        q=q,
        plan=plan,
        is_active=None if status is None else status == "active",
        program=program,
        sort=sort,
        limit=limit,
        offset=offset,
    )


@router.post("/users", response_model=AdminUserDetailOut, status_code=201)
async def post_admin_user(
    body: AdminCreateUserRequest, _admin: AdminUser, db: DbSession
) -> AdminUserDetailOut:
    return await admin_service.create_admin_user(db, body=body)


@router.get("/users/{user_id}", response_model=AdminUserDetailOut)
async def get_admin_user(
    user_id: uuid.UUID, _admin: AdminUser, db: DbSession
) -> AdminUserDetailOut:
    return await admin_service.get_admin_user_detail(db, user_id=user_id)


@router.patch("/users/{user_id}", response_model=AdminUserDetailOut)
async def patch_admin_user(
    user_id: uuid.UUID, body: AdminUpdateUserRequest, admin: AdminUser, db: DbSession
) -> AdminUserDetailOut:
    return await admin_service.update_admin_user(db, user_id=user_id, admin=admin, body=body)


@router.delete("/users/{user_id}", status_code=204)
async def delete_admin_user(user_id: uuid.UUID, admin: AdminUser, db: DbSession) -> Response:
    await admin_service.delete_admin_user(db, user_id=user_id, admin=admin)
    return Response(status_code=204)


@router.get("/users/{user_id}/saved-questions", response_model=AdminSavedQuestionListOut)
async def get_admin_user_saved_questions(
    user_id: uuid.UUID,
    _admin: AdminUser,
    db: DbSession,
    filters: QuestionFilterParams,
    q: SearchQuery = None,
    has_note: bool = Query(default=False, alias="hasNote"),
    limit: int = Query(default=30, ge=1, le=100),
    offset: Offset = 0,
) -> AdminSavedQuestionListOut:
    return await admin_service.list_admin_saved_questions(
        db, user_id=user_id, q=q, filters=filters, has_note=has_note, limit=limit, offset=offset
    )


# ---------------------------------------------------------------------------
# Student issues: saved questions and reports
# ---------------------------------------------------------------------------


@router.get("/saved-questions", response_model=AdminSavedQuestionListOut)
async def get_admin_saved_questions(
    _admin: AdminUser,
    db: DbSession,
    filters: QuestionFilterParams,
    q: SearchQuery = None,
    has_note: bool = Query(default=False, alias="hasNote"),
    limit: int = Query(default=30, ge=1, le=100),
    offset: Offset = 0,
) -> AdminSavedQuestionListOut:
    return await admin_service.list_admin_saved_questions(
        db, q=q, filters=filters, has_note=has_note, limit=limit, offset=offset
    )


@router.get("/saved-questions/hotspots", response_model=AdminSavedHotspotListOut)
async def get_admin_saved_hotspots(
    _admin: AdminUser,
    db: DbSession,
    filters: QuestionFilterParams,
    q: SearchQuery = None,
    days: Days = None,
    limit: int = Query(default=20, ge=1, le=100),
    offset: Offset = 0,
) -> AdminSavedHotspotListOut:
    return await admin_service.list_admin_saved_hotspots(
        db, q=q, filters=filters, days=days, limit=limit, offset=offset
    )


@router.get("/saved-questions/hotspots/{question_id}/savers", response_model=AdminQuestionSaversOut)
async def get_admin_question_savers(
    question_id: uuid.UUID, _admin: AdminUser, db: DbSession, days: Days = None
) -> AdminQuestionSaversOut:
    return await admin_service.list_question_savers(db, question_id=question_id, days=days)


@router.get("/reports", response_model=AdminQuestionReportListOut)
async def get_admin_reports(
    _admin: AdminUser,
    db: DbSession,
    status: Literal["open", "resolved", "all"] = "open",
    limit: int = Query(default=50, ge=1, le=100),
    offset: Offset = 0,
) -> AdminQuestionReportListOut:
    return await admin_service.list_admin_reports(
        db, status=None if status == "all" else status, limit=limit, offset=offset
    )


@router.patch("/reports/{report_id}", response_model=AdminQuestionReportOut)
async def patch_admin_report(
    report_id: uuid.UUID, body: AdminUpdateReportRequest, admin: AdminUser, db: DbSession
) -> AdminQuestionReportOut:
    return await admin_service.update_admin_report(db, report_id=report_id, admin=admin, body=body)
