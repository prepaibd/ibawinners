import uuid
from typing import Annotated

from fastapi import APIRouter, Query, Request

from app.api.deps import CurrentUser, DbSession, OptionalUser
from app.core.ratelimit import limiter
from app.models.content import AnswerType, Difficulty, QuestionStatus
from app.models.user import Program
from app.schemas.common import PaginatedResponse
from app.schemas.content import (
    GroupOut,
    QuestionDetailOut,
    QuestionOut,
    QuestionSolutionResponse,
)
from app.services import content as content_service

router = APIRouter(prefix="/questions", tags=["questions"])


@router.get("", response_model=PaginatedResponse[QuestionOut])
async def search_questions(
    db: DbSession,
    program: Program | None = None,
    exam: str | None = None,
    section: str | None = None,
    subject: str | None = None,
    module: str | None = None,
    topic: str | None = None,
    include_secondary: Annotated[bool, Query(alias="includeSecondary")] = True,
    subtopic: str | None = None,
    difficulty: Difficulty | None = None,
    question_format: Annotated[str | None, Query(alias="questionFormat", max_length=64)] = None,
    question_type: Annotated[str | None, Query(alias="questionType", max_length=64)] = None,
    answer_type: Annotated[AnswerType | None, Query(alias="answerType")] = None,
    status: QuestionStatus | None = None,
    has_image: Annotated[bool | None, Query(alias="hasImage")] = None,
    key_term: Annotated[str | None, Query(alias="keyTerm", max_length=120)] = None,
    q: Annotated[str | None, Query(max_length=200)] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> PaginatedResponse[QuestionOut]:
    return await content_service.search_questions(
        db,
        program=program,
        exam_ref=exam,
        section_ref=section,
        subject_ref=subject,
        module_ref=module,
        topic_ref=topic,
        include_secondary=include_secondary,
        subtopic_ref=subtopic,
        difficulty=difficulty,
        question_format=question_format,
        question_type=question_type,
        answer_type=answer_type,
        status=status,
        has_image=has_image,
        key_term=key_term,
        q=q,
        limit=limit,
        offset=offset,
    )


@router.get("/groups", response_model=list[GroupOut])
async def get_question_groups(
    db: DbSession,
    user: OptionalUser,
    ids: Annotated[list[uuid.UUID], Query(max_length=200)],
) -> list[GroupOut]:
    """Batch-load stimulus groups by id (for practice sets that span several papers)."""
    return await content_service.get_groups_by_ids(db, ids, user)


@router.get("/{question_ref}", response_model=QuestionDetailOut)
async def get_question(question_ref: str, db: DbSession) -> QuestionDetailOut:
    return await content_service.get_question_detail(db, question_ref)


@router.get("/{question_ref}/solution", response_model=QuestionSolutionResponse)
@limiter.limit("60/minute")
async def get_question_solution(
    request: Request, question_ref: str, user: CurrentUser, db: DbSession
) -> QuestionSolutionResponse:
    return await content_service.get_question_solution(db, question_ref, user)
