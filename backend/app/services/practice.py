"""Untimed practice service: single-question check/reveal and persistent practice sessions."""

from __future__ import annotations

import uuid
from collections import defaultdict
from datetime import UTC, datetime

from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.core.ids import parse_uuid
from app.models.content import (
    AnswerType,
    Exam,
    Question,
    QuestionGroup,
    QuestionStatus,
    Solution,
)
from app.models.practice import PracticeEntry, PracticeResult, PracticeSession
from app.models.user import User
from app.schemas.practice import (
    PracticeCheckOut,
    PracticeCheckRequest,
    PracticeEntryOut,
    PracticeSessionDetailOut,
    PracticeSessionSummaryOut,
    UpsertPracticeSessionRequest,
)
from app.services import content as content_service
from app.services import scoring


def _normalize_scope_key(scope_key: str) -> str:
    cleaned = scope_key.strip().strip("/")
    if not cleaned or len(cleaned) > 200:
        raise AppError(400, "invalid_scope_key", "scopeKey must be between 1 and 200 characters.")
    return cleaned


async def _resolve_question_ids(db: AsyncSession, refs: list[str]) -> list[uuid.UUID]:
    if not refs:
        return []
    uuid_refs: list[uuid.UUID] = []
    slug_refs: list[str] = []
    for ref in refs:
        uid = parse_uuid(ref)
        if uid is not None:
            uuid_refs.append(uid)
        else:
            slug_refs.append(ref)

    conditions = []
    if uuid_refs:
        conditions.append(Question.id.in_(uuid_refs))
    if slug_refs:
        conditions.append(Question.slug.in_(slug_refs))
    stmt = (
        select(Question.id, Question.slug)
        .join(Exam, Question.exam_id == Exam.id)
        .where(Exam.is_published.is_(True))
    )
    if len(conditions) == 2:
        stmt = stmt.where(conditions[0] | conditions[1])
    else:
        stmt = stmt.where(conditions[0])

    rows = (await db.execute(stmt)).all()
    by_id = {qid: qid for qid, _ in rows}
    by_slug = {slug: qid for qid, slug in rows}

    ordered: list[uuid.UUID] = []
    seen: set[uuid.UUID] = set()
    for ref in refs:
        uid = parse_uuid(ref)
        found = by_id.get(uid) if uid is not None else by_slug.get(ref)
        if found is None:
            raise AppError(404, "question_not_found", f"Question '{ref}' was not found.")
        if found not in seen:
            seen.add(found)
            ordered.append(found)
    return ordered


async def _seed_question_ids(db: AsyncSession, scope_key: str, q: Question) -> list[str]:
    """Initial question list for a session created by a check: the whole paper for `exam/...`."""
    if scope_key.startswith("exam/"):
        ids = (
            (
                await db.execute(
                    select(Question.id)
                    .where(Question.exam_id == q.exam_id)
                    .order_by(Question.order)
                )
            )
            .scalars()
            .all()
        )
        if ids:
            return [str(i) for i in ids]
    return [str(q.id)]


async def _build_session_detail(
    db: AsyncSession, session: PracticeSession
) -> PracticeSessionDetailOut:
    entries = (
        (await db.execute(select(PracticeEntry).where(PracticeEntry.session_id == session.id)))
        .scalars()
        .all()
    )
    return PracticeSessionDetailOut(
        id=session.id,
        scope_key=session.scope_key,
        title=session.title,
        question_ids=[uuid.UUID(qid) for qid in (session.question_ids or [])],
        current_index=session.current_index,
        created_at=session.created_at,
        updated_at=session.updated_at,
        entries={
            str(e.question_id): PracticeEntryOut(
                question_id=e.question_id,
                selected_options=list(e.selected_options or []),
                answer_text=e.answer_text,
                result=e.result,
                checked_at=e.checked_at,
                updated_at=e.updated_at,
            )
            for e in entries
        },
    )


async def check_practice_answer(
    db: AsyncSession, user: User, body: PracticeCheckRequest
) -> PracticeCheckOut:
    q = await content_service._resolve_question(db, body.question_id)
    exam = await db.get(Exam, q.exam_id)
    if exam is None:
        raise AppError(404, "question_not_found", f"Question '{body.question_id}' was not found.")
    content_service._check_exam_access(exam, user)

    sol = (
        await db.execute(select(Solution).where(Solution.question_id == q.id))
    ).scalar_one_or_none()
    if sol is None:
        raise AppError(404, "solution_not_found", "Solution is not available for this question.")
    group = await db.get(QuestionGroup, q.group_id)

    result: PracticeResult
    is_correct: bool | None

    if body.reveal:
        result = PracticeResult.revealed
        is_correct = None
    elif q.status == QuestionStatus.question_error or q.answer_type == AnswerType.open_ended:
        result = PracticeResult.done
        is_correct = None
    else:
        q_to_score = scoring.QuestionToScore(
            question_id=q.id,
            status=q.status,
            answer_type=q.answer_type,
            marks=q.marks,
            correct_options=list(sol.correct_options or []),
            answer_text=sol.answer_text,
        )
        grade = scoring.score_question(
            q_to_score,
            scoring.UserAnswer(
                selected_options=list(body.selected_options or []),
                answer_text=body.answer_text,
            ),
        )
        if grade.outcome == "blank":
            raise AppError(
                400,
                "answer_required",
                "Provide an answer or set reveal=true to view the solution.",
            )
        is_correct = grade.is_correct
        result = PracticeResult.correct if grade.is_correct else PracticeResult.wrong

    saved_scope: str | None = None
    # The first outcome recorded for a question in a session is the one that counts toward
    # stats and Progress: revealing then checking, or re-checking after a wrong answer, still
    # shows this check's verdict (`result`) but never upgrades the recorded outcome.
    recorded_result: PracticeResult = result
    if body.scope_key and body.scope_key.strip():
        saved_scope = _normalize_scope_key(body.scope_key)
        now = datetime.now(UTC)

        seed_ids = await _seed_question_ids(db, saved_scope, q)
        sess_stmt = (
            pg_insert(PracticeSession)
            .values(
                id=uuid.uuid4(),
                user_id=user.id,
                scope_key=saved_scope,
                title=(body.session_title or saved_scope)[:200],
                question_ids=seed_ids,
                current_index=0,
                created_at=now,
                updated_at=now,
            )
            .on_conflict_do_update(
                index_elements=[PracticeSession.user_id, PracticeSession.scope_key],
                set_={"updated_at": now},
            )
            .returning(PracticeSession.id)
        )
        session_id = (await db.execute(sess_stmt)).scalar_one()

        # Keep the session's question list a superset of what was answered, so counts stay sane
        # even if the client never syncs the full list.
        session = await db.get(PracticeSession, session_id)
        if session is not None and str(q.id) not in (session.question_ids or []):
            session.question_ids = [*(session.question_ids or []), str(q.id)]

        existing = await db.get(PracticeEntry, (session_id, q.id))
        if existing is not None and existing.result is not None:
            recorded_result = existing.result

        entry_stmt = (
            pg_insert(PracticeEntry)
            .values(
                session_id=session_id,
                question_id=q.id,
                selected_options=list(body.selected_options or []),
                answer_text=body.answer_text,
                result=recorded_result,
                checked_at=now,
                updated_at=now,
            )
            .on_conflict_do_update(
                index_elements=[PracticeEntry.session_id, PracticeEntry.question_id],
                set_={
                    "selected_options": list(body.selected_options or []),
                    "answer_text": body.answer_text,
                    "result": recorded_result,
                    "checked_at": (
                        existing.checked_at
                        if existing is not None and existing.checked_at is not None
                        else now
                    ),
                    "updated_at": now,
                },
            )
        )
        await db.execute(entry_stmt)
        await db.commit()

    return PracticeCheckOut(
        question_id=q.id,
        question_slug=q.slug,
        result=result,
        recorded_result=recorded_result,
        is_correct=is_correct,
        solution=content_service.serialize_solution(sol, q.slug),
        group_solution=content_service.serialize_group_solution(group),
        scope_key=saved_scope,
    )


async def list_practice_sessions(
    db: AsyncSession, user: User
) -> list[PracticeSessionSummaryOut]:
    sessions = list(
        (
            await db.execute(
                select(PracticeSession)
                .where(PracticeSession.user_id == user.id)
                .order_by(PracticeSession.updated_at.desc())
            )
        )
        .scalars()
        .all()
    )
    if not sessions:
        return []

    session_ids = [s.id for s in sessions]
    stats_rows = (
        await db.execute(
            select(PracticeEntry.session_id, PracticeEntry.question_id, PracticeEntry.result)
            .where(PracticeEntry.session_id.in_(session_ids))
        )
    ).all()

    by_session: dict[uuid.UUID, list[tuple[uuid.UUID, PracticeResult | None]]] = defaultdict(list)
    for sid, qid, res in stats_rows:
        by_session[sid].append((qid, res))

    def per_session_counts(sess: PracticeSession) -> dict[PracticeResult | None, int]:
        allowed = set(sess.question_ids or [])
        c: dict[PracticeResult | None, int] = defaultdict(int)
        for qid, res in by_session[sess.id]:
            if str(qid) in allowed:
                c[res] += 1
        return c

    out: list[PracticeSessionSummaryOut] = []
    for s in sessions:
        c = per_session_counts(s)
        correct_c = c[PracticeResult.correct]
        wrong_c = c[PracticeResult.wrong]
        revealed_c = c[PracticeResult.revealed]
        done_c = c[PracticeResult.done]
        answered_c = correct_c + wrong_c + revealed_c + done_c
        out.append(
            PracticeSessionSummaryOut(
                id=s.id,
                scope_key=s.scope_key,
                title=s.title,
                question_count=len(s.question_ids or []),
                answered_count=answered_c,
                correct_count=correct_c,
                wrong_count=wrong_c,
                revealed_count=revealed_c,
                done_count=done_c,
                current_index=s.current_index,
                created_at=s.created_at,
                updated_at=s.updated_at,
            )
        )
    return out


async def get_practice_session(
    db: AsyncSession, user: User, scope_key: str
) -> PracticeSessionDetailOut | None:
    cleaned = _normalize_scope_key(scope_key)
    session = (
        await db.execute(
            select(PracticeSession).where(
                PracticeSession.user_id == user.id,
                PracticeSession.scope_key == cleaned,
            )
        )
    ).scalar_one_or_none()
    if session is None:
        return None
    return await _build_session_detail(db, session)


async def upsert_practice_session(
    db: AsyncSession, user: User, scope_key: str, body: UpsertPracticeSessionRequest
) -> PracticeSessionDetailOut:
    cleaned = _normalize_scope_key(scope_key)
    resolved_qids = await _resolve_question_ids(db, body.question_ids)

    if resolved_qids and body.current_index >= len(resolved_qids):
        raise AppError(
            400,
            "invalid_current_index",
            f"currentIndex must be between 0 and {len(resolved_qids) - 1}.",
        )

    now = datetime.now(UTC)
    stmt = (
        pg_insert(PracticeSession)
        .values(
            id=uuid.uuid4(),
            user_id=user.id,
            scope_key=cleaned,
            title=body.title,
            question_ids=[str(qid) for qid in resolved_qids],
            current_index=body.current_index if resolved_qids else 0,
            created_at=now,
            updated_at=now,
        )
        .on_conflict_do_update(
            index_elements=[PracticeSession.user_id, PracticeSession.scope_key],
            set_={
                "title": body.title,
                "question_ids": [str(qid) for qid in resolved_qids],
                "current_index": body.current_index if resolved_qids else 0,
                "updated_at": now,
            },
        )
        .returning(PracticeSession.id)
    )
    session_id = (await db.execute(stmt)).scalar_one()

    if body.entries:
        entry_refs = [e.question_id for e in body.entries]
        entry_uuids = await _resolve_question_ids(db, entry_refs)
        # Map each ref to its canonical UUID in order
        ref_to_uuid: dict[str, uuid.UUID] = {}
        # Resolve lookup cleanly without relying on dedup index shift
        for ref in entry_refs:
            if ref in ref_to_uuid:
                continue
            uid = parse_uuid(ref)
            if uid is not None and uid in entry_uuids:
                ref_to_uuid[ref] = uid
        missing_slugs = [r for r in entry_refs if r not in ref_to_uuid]
        if missing_slugs:
            slug_rows = (
                await db.execute(
                    select(Question.slug, Question.id).where(Question.slug.in_(missing_slugs))
                )
            ).all()
            for slug, qid in slug_rows:
                ref_to_uuid[slug] = qid

        # Drafts only (selected options / essay text). `result` and `checked_at` are written
        # exclusively by POST /practice/check, so clients cannot record their own outcomes.
        for entry in body.entries:
            qid = ref_to_uuid[entry.question_id]
            e_stmt = (
                pg_insert(PracticeEntry)
                .values(
                    session_id=session_id,
                    question_id=qid,
                    selected_options=list(entry.selected_options or []),
                    answer_text=entry.answer_text,
                    result=None,
                    checked_at=None,
                    updated_at=now,
                )
                .on_conflict_do_update(
                    index_elements=[PracticeEntry.session_id, PracticeEntry.question_id],
                    set_={
                        "selected_options": list(entry.selected_options or []),
                        "answer_text": entry.answer_text,
                        "updated_at": now,
                    },
                )
            )
            await db.execute(e_stmt)

    await db.commit()
    session = await db.get(PracticeSession, session_id)
    assert session is not None
    return await _build_session_detail(db, session)


async def delete_practice_session(
    db: AsyncSession, user: User, scope_key: str
) -> None:
    cleaned = _normalize_scope_key(scope_key)
    res = await db.execute(
        delete(PracticeSession).where(
            PracticeSession.user_id == user.id,
            PracticeSession.scope_key == cleaned,
        )
    )
    if res.rowcount == 0:
        raise AppError(
            404,
            "practice_session_not_found",
            f"Practice session '{cleaned}' was not found.",
        )
    await db.commit()
