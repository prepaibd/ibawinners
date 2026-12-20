from fastapi import APIRouter, Request, Response

from app.api.deps import CurrentUser, DbSession
from app.core.ratelimit import limiter
from app.models import QuestionReport
from app.schemas.ai import ReportRequest
from app.services import content as content_service

router = APIRouter(prefix="/reports", tags=["reports"])


@router.post("", status_code=204)
@limiter.limit("10/minute")
async def report_question(
    request: Request, body: ReportRequest, user: CurrentUser, db: DbSession
) -> Response:
    question = await content_service._resolve_question(db, body.question_id)
    note = (body.note or "").strip() or None
    db.add(
        QuestionReport(user_id=user.id, question_id=question.id, reason=body.reason, note=note)
    )
    await db.commit()
    return Response(status_code=204)
