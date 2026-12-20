from fastapi import APIRouter, Query

from app.api.deps import DbSession
from app.schemas.common import PaginatedResponse
from app.schemas.content import KeyTermDetailOut, KeyTermSummaryOut
from app.services import content as content_service

router = APIRouter(prefix="/key-terms", tags=["key-terms"])


@router.get("", response_model=PaginatedResponse[KeyTermSummaryOut])
async def list_key_terms(
    db: DbSession,
    q: str | None = Query(default=None, max_length=120),
    min_count: int = Query(default=1, ge=1, alias="minCount"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
) -> PaginatedResponse[KeyTermSummaryOut]:
    return await content_service.list_key_terms(
        db, q=q, min_count=min_count, limit=limit, offset=offset
    )


@router.get("/{term_ref}", response_model=KeyTermDetailOut)
async def get_key_term(term_ref: str, db: DbSession) -> KeyTermDetailOut:
    return await content_service.get_key_term_detail(db, term_ref)
