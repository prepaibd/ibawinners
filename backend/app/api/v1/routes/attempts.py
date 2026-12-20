import uuid
from typing import Annotated

from fastapi import APIRouter, Body, Query

from app.api.deps import CurrentUser, DbSession
from app.models.practice import AttemptKind, AttemptStatus
from app.schemas.common import PaginatedResponse
from app.schemas.practice import (
    AttemptActiveOut,
    AttemptReviewOut,
    AttemptSummaryOut,
    ExamAttemptSummaryOut,
    SaveAttemptAnswersOut,
    SaveAttemptAnswersRequest,
    StartAttemptRequest,
    SubmitAttemptRequest,
)
from app.services import attempts as attempts_service

router = APIRouter(prefix="/attempts", tags=["attempts"])


@router.post("", response_model=AttemptActiveOut)
async def start_attempt(
    body: StartAttemptRequest, user: CurrentUser, db: DbSession
) -> AttemptActiveOut:
    return await attempts_service.start_attempt(db, user, body)


@router.get("", response_model=PaginatedResponse[AttemptSummaryOut])
async def list_attempts(
    user: CurrentUser,
    db: DbSession,
    status: AttemptStatus | None = None,
    kind: AttemptKind | None = None,
    exam: str | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> PaginatedResponse[AttemptSummaryOut]:
    return await attempts_service.list_attempts(
        db, user, status=status, kind=kind, exam_ref=exam, limit=limit, offset=offset
    )


@router.get("/exam-summary", response_model=list[ExamAttemptSummaryOut])
async def exam_attempt_summaries(
    user: CurrentUser, db: DbSession, exam: str | None = None
) -> list[ExamAttemptSummaryOut]:
    """Per-paper best score, attempt count, active attempt and recent results."""
    return await attempts_service.exam_attempt_summaries(db, user, exam)


@router.get("/{attempt_id}", response_model=AttemptActiveOut)
async def get_attempt(
    attempt_id: uuid.UUID, user: CurrentUser, db: DbSession
) -> AttemptActiveOut:
    return await attempts_service.get_attempt(db, user, attempt_id)


@router.patch("/{attempt_id}/answers", response_model=SaveAttemptAnswersOut)
async def save_attempt_answers(
    attempt_id: uuid.UUID,
    body: SaveAttemptAnswersRequest,
    user: CurrentUser,
    db: DbSession,
) -> SaveAttemptAnswersOut:
    return await attempts_service.save_attempt_answers(db, user, attempt_id, body)


@router.post("/{attempt_id}/submit", response_model=AttemptReviewOut)
async def submit_attempt(
    attempt_id: uuid.UUID,
    user: CurrentUser,
    db: DbSession,
    body: Annotated[SubmitAttemptRequest | None, Body()] = None,
) -> AttemptReviewOut:
    return await attempts_service.submit_attempt(db, user, attempt_id, body)


@router.get("/{attempt_id}/review", response_model=AttemptReviewOut)
async def get_attempt_review(
    attempt_id: uuid.UUID, user: CurrentUser, db: DbSession
) -> AttemptReviewOut:
    return await attempts_service.get_attempt_review(db, user, attempt_id)


@router.post("/{attempt_id}/abandon", response_model=AttemptSummaryOut)
async def abandon_attempt(
    attempt_id: uuid.UUID, user: CurrentUser, db: DbSession
) -> AttemptSummaryOut:
    return await attempts_service.abandon_attempt(db, user, attempt_id)
