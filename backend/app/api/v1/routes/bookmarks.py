import uuid
from typing import Annotated

from fastapi import APIRouter, Query, Response

from app.api.deps import CurrentUser, DbSession
from app.models.practice import BookmarkItemType
from app.schemas.common import PaginatedResponse
from app.schemas.practice import BookmarkOut, CreateBookmarkRequest
from app.services import bookmarks as bookmarks_service

router = APIRouter(prefix="/bookmarks", tags=["bookmarks"])


@router.get("", response_model=PaginatedResponse[BookmarkOut])
async def list_bookmarks(
    user: CurrentUser,
    db: DbSession,
    item_type: Annotated[BookmarkItemType | None, Query(alias="itemType")] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> PaginatedResponse[BookmarkOut]:
    return await bookmarks_service.list_bookmarks(
        db, user, item_type=item_type, limit=limit, offset=offset
    )


@router.post("", response_model=BookmarkOut, status_code=201)
async def create_bookmark(
    body: CreateBookmarkRequest, user: CurrentUser, db: DbSession
) -> BookmarkOut:
    return await bookmarks_service.create_bookmark(db, user, body)


# Registered before /{bookmark_id} so "by-item" is never parsed as a UUID.
@router.delete("/by-item", status_code=204)
async def delete_bookmark_by_item(
    user: CurrentUser,
    db: DbSession,
    item_type: Annotated[BookmarkItemType, Query(alias="itemType")],
    item_id: Annotated[str, Query(alias="itemId", min_length=1, max_length=160)],
) -> Response:
    await bookmarks_service.delete_bookmark_by_item(db, user, item_type, item_id)
    return Response(status_code=204)


@router.delete("/{bookmark_id}", status_code=204)
async def delete_bookmark(
    bookmark_id: uuid.UUID, user: CurrentUser, db: DbSession
) -> Response:
    await bookmarks_service.delete_bookmark(db, user, bookmark_id)
    return Response(status_code=204)
