from fastapi import APIRouter, Query

from app.api.deps import DbSession, OptionalUser
from app.models.user import Program
from app.schemas.content import ExamAnalyticsOut, ExamDetailOut, ExamSummaryOut
from app.services import content as content_service

router = APIRouter(prefix="/exams", tags=["exams"])


@router.get("", response_model=list[ExamSummaryOut])
async def list_exams(
    db: DbSession,
    program: Program | None = None,
    year: int | None = Query(default=None, ge=1990, le=2100),
    q: str | None = Query(default=None, max_length=100),
) -> list[ExamSummaryOut]:
    return await content_service.list_exams(db, program=program, year=year, q=q)


@router.get("/{exam_ref}/analytics", response_model=ExamAnalyticsOut)
async def get_exam_analytics(exam_ref: str, db: DbSession) -> ExamAnalyticsOut:
    return await content_service.get_exam_analytics(db, exam_ref)


@router.get("/{exam_ref}", response_model=ExamDetailOut)
async def get_exam(exam_ref: str, db: DbSession, user: OptionalUser) -> ExamDetailOut:
    return await content_service.get_exam_detail(db, exam_ref, user)
