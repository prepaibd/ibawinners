from fastapi import APIRouter, Query, Response

from app.api.deps import DbSession
from app.models.user import Program
from app.schemas.taxonomy import (
    SubjectSummaryOut,
    TaxonomyEnumsOut,
    TaxonomyTreeOut,
    TopicDetailOut,
    TopicSummaryOut,
)
from app.services import taxonomy as taxonomy_service

router = APIRouter(prefix="/taxonomy", tags=["taxonomy"])


@router.get("/tree", response_model=TaxonomyTreeOut)
async def get_taxonomy_tree(
    response: Response, db: DbSession, program: Program | None = None
) -> TaxonomyTreeOut:
    response.headers["Cache-Control"] = "public, max-age=300"
    return await taxonomy_service.get_taxonomy_tree(db, program=program)


@router.get("/subjects", response_model=list[SubjectSummaryOut])
async def list_subjects(
    response: Response, db: DbSession, program: Program | None = None
) -> list[SubjectSummaryOut]:
    response.headers["Cache-Control"] = "public, max-age=300"
    return await taxonomy_service.list_subjects(db, program=program)


@router.get("/topics", response_model=list[TopicSummaryOut])
async def list_topics(
    db: DbSession,
    subject: str | None = None,
    module: str | None = None,
    program: Program | None = None,
    include_study_only: bool = Query(default=True, alias="includeStudyOnly"),
    q: str | None = Query(default=None, max_length=100),
) -> list[TopicSummaryOut]:
    return await taxonomy_service.list_topics(
        db,
        subject_ref=subject,
        module_ref=module,
        program=program,
        include_study_only=include_study_only,
        q=q,
    )


@router.get("/topics/{topic_ref}", response_model=TopicDetailOut)
async def get_topic_detail(
    topic_ref: str, db: DbSession, program: Program | None = None
) -> TopicDetailOut:
    return await taxonomy_service.get_topic_detail(db, topic_ref, program=program)


@router.get("/enums", response_model=TaxonomyEnumsOut)
async def get_enums(response: Response, db: DbSession) -> TaxonomyEnumsOut:
    response.headers["Cache-Control"] = "public, max-age=300"
    return await taxonomy_service.get_enums(db)
