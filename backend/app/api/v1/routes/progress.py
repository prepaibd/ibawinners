from typing import Annotated

from fastapi import APIRouter, Query

from app.api.deps import CurrentUser, DbSession
from app.models.user import Program
from app.schemas.practice import ProgressOverviewOut, TopicProgressOut
from app.services import progress as progress_service
from app.services.progress import TopicSort

router = APIRouter(prefix="/progress", tags=["progress"])


@router.get("/overview", response_model=ProgressOverviewOut)
async def get_progress_overview(user: CurrentUser, db: DbSession) -> ProgressOverviewOut:
    return await progress_service.get_progress_overview(db, user)


@router.get("/topics", response_model=list[TopicProgressOut])
async def get_topic_progress(
    user: CurrentUser,
    db: DbSession,
    subject: str | None = None,
    module: str | None = None,
    program: Program | None = None,
    include_study_only: Annotated[bool, Query(alias="includeStudyOnly")] = False,
    attempted_only: Annotated[bool, Query(alias="attemptedOnly")] = False,
    sort: TopicSort = "order",
) -> list[TopicProgressOut]:
    return await progress_service.get_topic_progress(
        db,
        user,
        subject_ref=subject,
        module_ref=module,
        program=program,
        include_study_only=include_study_only,
        attempted_only=attempted_only,
        sort=sort,
    )
