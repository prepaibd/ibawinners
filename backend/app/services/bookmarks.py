"""Bookmarks service: polymorphic UUID bookmarks with zero-N+1 batch preview hydration."""

from __future__ import annotations

import uuid

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.core.ids import parse_uuid
from app.models.content import Exam, KeyTerm, Question
from app.models.practice import Bookmark, BookmarkItemType
from app.models.taxonomy import Module, Subject, Topic
from app.models.user import User
from app.schemas.common import PaginatedResponse
from app.schemas.practice import (
    BookmarkKeyTermPreviewOut,
    BookmarkOut,
    BookmarkQuestionPreviewOut,
    BookmarkTopicPreviewOut,
    CreateBookmarkRequest,
)
from app.services import content as content_service
from app.services.taxonomy import resolve_topic


async def _resolve_key_term(db: AsyncSession, ref: str) -> KeyTerm:
    uid = parse_uuid(ref)
    if uid is not None:
        stmt = select(KeyTerm).where(KeyTerm.id == uid)
    else:
        stmt = select(KeyTerm).where(KeyTerm.normalized_term == ref.strip().lower())
    kt = (await db.execute(stmt)).scalar_one_or_none()
    if kt is None:
        raise AppError(404, "key_term_not_found", f"Key term '{ref}' was not found.")
    return kt


async def _resolve_target_uuid(
    db: AsyncSession, item_type: BookmarkItemType, item_ref: str
) -> uuid.UUID:
    if item_type == BookmarkItemType.question:
        q = await content_service._resolve_question(db, item_ref)
        return q.id
    if item_type == BookmarkItemType.topic:
        t = await resolve_topic(db, item_ref)
        return t.id
    kt = await _resolve_key_term(db, item_ref)
    return kt.id


async def _hydrate_bookmarks(db: AsyncSession, bookmarks: list[Bookmark]) -> list[BookmarkOut]:
    if not bookmarks:
        return []

    q_ids = {b.item_id for b in bookmarks if b.item_type == BookmarkItemType.question}
    t_ids = {b.item_id for b in bookmarks if b.item_type == BookmarkItemType.topic}
    kt_ids = {b.item_id for b in bookmarks if b.item_type == BookmarkItemType.key_term}

    q_previews: dict[uuid.UUID, BookmarkQuestionPreviewOut] = {}
    if q_ids:
        q_rows = (
            await db.execute(
                select(
                    Question.id,
                    Question.slug,
                    Question.stem,
                    Question.difficulty,
                    Question.answer_type,
                    Exam.id,
                    Exam.slug,
                    Exam.title,
                    Subject.slug,
                    Topic.id,
                    Topic.slug,
                    Topic.name,
                )
                .join(Exam, Question.exam_id == Exam.id)
                .join(Subject, Question.subject_id == Subject.id)
                .join(Topic, Question.topic_id == Topic.id)
                .where(Question.id.in_(q_ids))
            )
        ).all()
        for (
            qid,
            qslug,
            stem,
            diff,
            atype,
            eid,
            eslug,
            etitle,
            sslug,
            tid,
            tslug,
            tname,
        ) in q_rows:
            q_previews[qid] = BookmarkQuestionPreviewOut(
                id=qid,
                slug=qslug,
                stem=stem,
                difficulty=diff,
                answer_type=atype,
                exam_id=eid,
                exam_slug=eslug,
                exam_title=etitle,
                subject_slug=sslug,
                topic_id=tid,
                topic_slug=tslug,
                topic_name=tname,
            )

    t_previews: dict[uuid.UUID, BookmarkTopicPreviewOut] = {}
    if t_ids:
        t_rows = (
            await db.execute(
                select(
                    Topic.id,
                    Topic.slug,
                    Topic.name,
                    Topic.subject_id,
                    Subject.slug,
                    Topic.module_id,
                    Module.slug,
                    Topic.question_count,
                )
                .join(Subject, Topic.subject_id == Subject.id)
                .join(Module, Topic.module_id == Module.id)
                .where(Topic.id.in_(t_ids))
            )
        ).all()
        for tid, tslug, tname, sid, sslug, mid, mslug, qcnt in t_rows:
            t_previews[tid] = BookmarkTopicPreviewOut(
                id=tid,
                slug=tslug,
                name=tname,
                subject_id=sid,
                subject_slug=sslug,
                module_id=mid,
                module_slug=mslug,
                question_count=qcnt,
            )

    kt_previews: dict[uuid.UUID, BookmarkKeyTermPreviewOut] = {}
    if kt_ids:
        kt_rows = (
            (await db.execute(select(KeyTerm).where(KeyTerm.id.in_(kt_ids)))).scalars().all()
        )
        for kt in kt_rows:
            kt_previews[kt.id] = BookmarkKeyTermPreviewOut(
                id=kt.id,
                term=kt.term,
                normalized_term=kt.normalized_term,
                question_count=kt.question_count,
            )

    result: list[BookmarkOut] = []
    for b in bookmarks:
        preview: (
            BookmarkQuestionPreviewOut
            | BookmarkTopicPreviewOut
            | BookmarkKeyTermPreviewOut
            | None
        )
        if b.item_type == BookmarkItemType.question:
            preview = q_previews.get(b.item_id)
        elif b.item_type == BookmarkItemType.topic:
            preview = t_previews.get(b.item_id)
        else:
            preview = kt_previews.get(b.item_id)

        result.append(
            BookmarkOut(
                id=b.id,
                item_type=b.item_type,
                item_id=b.item_id,
                note=b.note,
                created_at=b.created_at,
                preview=preview,
            )
        )
    return result


async def list_bookmarks(
    db: AsyncSession,
    user: User,
    *,
    item_type: BookmarkItemType | None = None,
    limit: int = 50,
    offset: int = 0,
) -> PaginatedResponse[BookmarkOut]:
    base_stmt = select(Bookmark).where(Bookmark.user_id == user.id)
    if item_type is not None:
        base_stmt = base_stmt.where(Bookmark.item_type == item_type)

    total = int(
        (await db.execute(select(func.count()).select_from(base_stmt.subquery()))).scalar_one()
    )
    rows = list(
        (
            await db.execute(
                base_stmt.order_by(Bookmark.created_at.desc()).limit(limit).offset(offset)
            )
        )
        .scalars()
        .all()
    )
    items = await _hydrate_bookmarks(db, rows)
    return PaginatedResponse(
        items=items,
        total=total,
        limit=limit,
        offset=offset,
        has_more=(offset + len(items)) < total,
    )


async def create_bookmark(
    db: AsyncSession, user: User, body: CreateBookmarkRequest
) -> BookmarkOut:
    target_uuid = await _resolve_target_uuid(db, body.item_type, body.item_id)
    note = body.note.strip() if body.note is not None else None
    if note == "":
        note = None

    update_set: dict = {}
    if "note" in body.model_fields_set:
        update_set["note"] = note

    if update_set:
        stmt = (
            pg_insert(Bookmark)
            .values(
                id=uuid.uuid4(),
                user_id=user.id,
                item_type=body.item_type,
                item_id=target_uuid,
                note=note,
            )
            .on_conflict_do_update(
                index_elements=[Bookmark.user_id, Bookmark.item_type, Bookmark.item_id],
                set_=update_set,
            )
            .returning(Bookmark.id)
        )
        bookmark_id = (await db.execute(stmt)).scalar_one()
    else:
        stmt = (
            pg_insert(Bookmark)
            .values(
                id=uuid.uuid4(),
                user_id=user.id,
                item_type=body.item_type,
                item_id=target_uuid,
                note=note,
            )
            .on_conflict_do_nothing(
                index_elements=[Bookmark.user_id, Bookmark.item_type, Bookmark.item_id]
            )
            .returning(Bookmark.id)
        )
        bookmark_id = (await db.execute(stmt)).scalar_one_or_none()
        if bookmark_id is None:
            bookmark_id = (
                await db.execute(
                    select(Bookmark.id).where(
                        Bookmark.user_id == user.id,
                        Bookmark.item_type == body.item_type,
                        Bookmark.item_id == target_uuid,
                    )
                )
            ).scalar_one()

    await db.commit()
    bookmark = await db.get(Bookmark, bookmark_id)
    assert bookmark is not None
    return (await _hydrate_bookmarks(db, [bookmark]))[0]


async def delete_bookmark(db: AsyncSession, user: User, bookmark_id: uuid.UUID) -> None:
    res = await db.execute(
        delete(Bookmark).where(Bookmark.id == bookmark_id, Bookmark.user_id == user.id)
    )
    if res.rowcount == 0:
        raise AppError(404, "bookmark_not_found", "Bookmark was not found.")
    await db.commit()


async def delete_bookmark_by_item(
    db: AsyncSession, user: User, item_type: BookmarkItemType, item_ref: str
) -> None:
    target_uuid = await _resolve_target_uuid(db, item_type, item_ref)
    res = await db.execute(
        delete(Bookmark).where(
            Bookmark.user_id == user.id,
            Bookmark.item_type == item_type,
            Bookmark.item_id == target_uuid,
        )
    )
    if res.rowcount == 0:
        raise AppError(404, "bookmark_not_found", "Bookmark was not found.")
    await db.commit()
