from fastapi import APIRouter, Request, Response

from app.api.deps import CurrentUser, DbSession
from app.core.ratelimit import limiter
from app.schemas.practice import (
    PracticeCheckOut,
    PracticeCheckRequest,
    PracticeSessionDetailOut,
    PracticeSessionSummaryOut,
    UpsertPracticeSessionRequest,
)
from app.services import practice as practice_service

router = APIRouter(prefix="/practice", tags=["practice"])


@router.post("/check", response_model=PracticeCheckOut)
@limiter.limit("120/minute")
async def check_practice_answer(
    request: Request,
    body: PracticeCheckRequest,
    user: CurrentUser,
    db: DbSession,
) -> PracticeCheckOut:
    return await practice_service.check_practice_answer(db, user, body)


@router.get("/sessions", response_model=list[PracticeSessionSummaryOut])
async def list_practice_sessions(
    user: CurrentUser, db: DbSession
) -> list[PracticeSessionSummaryOut]:
    return await practice_service.list_practice_sessions(db, user)


@router.get("/sessions/{scope_key:path}", response_model=PracticeSessionDetailOut | None)
async def get_practice_session(
    scope_key: str, user: CurrentUser, db: DbSession
) -> PracticeSessionDetailOut | None:
    """The user's session for this scope, or `null` if they haven't started it yet."""
    return await practice_service.get_practice_session(db, user, scope_key)


@router.put("/sessions/{scope_key:path}", response_model=PracticeSessionDetailOut)
async def upsert_practice_session(
    scope_key: str,
    body: UpsertPracticeSessionRequest,
    user: CurrentUser,
    db: DbSession,
) -> PracticeSessionDetailOut:
    return await practice_service.upsert_practice_session(db, user, scope_key, body)


@router.delete("/sessions/{scope_key:path}", status_code=204)
async def delete_practice_session(
    scope_key: str, user: CurrentUser, db: DbSession
) -> Response:
    await practice_service.delete_practice_session(db, user, scope_key)
    return Response(status_code=204)
