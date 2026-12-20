import uuid
from typing import Literal

from fastapi import APIRouter, Query, Request, Response

from app.api.deps import CurrentUser, DbSession
from app.core.ratelimit import limiter
from app.schemas.ai import (
    AiUsageOut,
    AskRequest,
    AskResponse,
    MessageOut,
    ThreadOut,
    ThreadSummary,
)
from app.services import ai_tutor

router = APIRouter(prefix="/ai", tags=["ai"])


@router.get("/usage", response_model=AiUsageOut)
async def get_usage(user: CurrentUser, db: DbSession) -> AiUsageOut:
    return await ai_tutor.usage_for(db, user)


@router.post("/ask", response_model=AskResponse)
@limiter.limit("20/minute")
async def ask(request: Request, body: AskRequest, user: CurrentUser, db: DbSession) -> AskResponse:
    thread, msgs, cached = await ai_tutor.ask(db, user, body)
    return AskResponse(
        reply=msgs[-1].text,
        cached=cached,
        usage=await ai_tutor.usage_for(db, user),
        thread_id=thread.id,
        title=thread.title,
        messages=[MessageOut.model_validate(m) for m in msgs],
    )


@router.get("/threads", response_model=list[ThreadSummary])
async def list_threads(
    user: CurrentUser,
    db: DbSession,
    kind: Literal["question", "general"] | None = None,
    limit: int = Query(default=50, ge=1, le=100),
) -> list[ThreadSummary]:
    return await ai_tutor.list_threads(db, user, kind, limit)


# Declared before /threads/{thread_id} so "question" isn't parsed as an id.
@router.get("/threads/question", response_model=ThreadOut | None)
async def get_question_thread(
    user: CurrentUser, db: DbSession, question_id: str = Query(alias="questionId", max_length=120)
) -> ThreadOut | None:
    return await ai_tutor.get_question_thread(db, user, question_id)


@router.get("/threads/{thread_id}", response_model=ThreadOut)
async def get_thread(thread_id: uuid.UUID, user: CurrentUser, db: DbSession) -> ThreadOut:
    return await ai_tutor.get_thread(db, user, thread_id)


@router.delete("/threads/{thread_id}", status_code=204)
async def delete_thread(thread_id: uuid.UUID, user: CurrentUser, db: DbSession) -> Response:
    await ai_tutor.delete_thread(db, user, thread_id)
    return Response(status_code=204)
