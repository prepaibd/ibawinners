"""Admin panel: user management, class-wide saved questions and question-report triage."""

from __future__ import annotations

import uuid
from collections import defaultdict
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any, Literal

from sqlalchemy import ColumnElement, Select, and_, delete, func, or_, select, union_all
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.ids import parse_uuid
from app.models import (
    Attempt,
    AttemptAnswer,
    AttemptStatus,
    Bookmark,
    BookmarkItemType,
    Difficulty,
    Exam,
    PaymentRequest,
    Plan,
    PracticeEntry,
    PracticeResult,
    PracticeSession,
    Program,
    Question,
    QuestionReport,
    Subject,
    Topic,
    User,
)
from app.schemas.admin import (
    AdminCreateUserRequest,
    AdminQuestionReportListOut,
    AdminQuestionReportOut,
    AdminQuestionSaverOut,
    AdminQuestionSaversOut,
    AdminReportUserOut,
    AdminSavedHotspotItemOut,
    AdminSavedHotspotListOut,
    AdminSavedQuestionEntryOut,
    AdminSavedQuestionListOut,
    AdminUpdateReportRequest,
    AdminUpdateUserRequest,
    AdminUserCountsOut,
    AdminUserDetailOut,
    AdminUserListOut,
    AdminUserSummaryOut,
    AdminWeakTopicOut,
    ReportStatus,
    StudentResult,
)
from app.schemas.payment import PaymentRequestOut
from app.schemas.practice import BookmarkQuestionPreviewOut
from app.services import scoring
from app.services.auth import get_user_by_email
from app.services.payments import extended_expiry
from app.services.progress import _load_graded_events
from app.services.tokens import revoke_all_sessions

UserSort = Literal["newest", "last_login", "name", "saved", "attempts"]

WEAK_TOPIC_MIN_ANSWERS = 2
WEAK_TOPICS_LIMIT = 5
RECENT_PAYMENTS_LIMIT = 10
RECENT_NOTES_PER_QUESTION = 3


# ---------------------------------------------------------------------------
# Users
# ---------------------------------------------------------------------------


def _premium_now(now: datetime) -> ColumnElement[bool]:
    return and_(
        User.plan == Plan.premium,
        or_(User.plan_renews_at.is_(None), User.plan_renews_at > now),
    )


def _effective_plan(user: User, now: datetime) -> Plan:
    expired = user.plan_renews_at is not None and user.plan_renews_at <= now
    return Plan.free if expired else user.plan


def _users_with_activity() -> tuple[Select, ColumnElement[int], ColumnElement[int]]:
    """SELECT user, saved-question count, submitted-attempt count (one row per user)."""
    saved = (
        select(Bookmark.user_id, func.count().label("n"))
        .join(Question, Question.id == Bookmark.item_id)
        .where(Bookmark.item_type == BookmarkItemType.question)
        .group_by(Bookmark.user_id)
        .subquery()
    )
    attempts = (
        select(Attempt.user_id, func.count().label("n"))
        .where(Attempt.status == AttemptStatus.submitted)
        .group_by(Attempt.user_id)
        .subquery()
    )
    saved_n = func.coalesce(saved.c.n, 0)
    attempts_n = func.coalesce(attempts.c.n, 0)
    stmt = (
        select(User, saved_n, attempts_n)
        .outerjoin(saved, saved.c.user_id == User.id)
        .outerjoin(attempts, attempts.c.user_id == User.id)
    )
    return stmt, saved_n, attempts_n


def _summary_fields(user: User, saved: int, attempts: int, now: datetime) -> dict[str, Any]:
    return {
        "id": user.id,
        "name": user.name,
        "email": user.email,
        "program": user.program,
        "plan": user.plan,
        "effective_plan": _effective_plan(user, now),
        "plan_renews_at": user.plan_renews_at,
        "is_active": user.is_active,
        "is_admin": get_settings().is_admin_email(user.email),
        "created_at": user.created_at,
        "last_login_at": user.last_login_at,
        "saved_questions_count": saved,
        "attempts_count": attempts,
    }


async def list_admin_users(
    db: AsyncSession,
    *,
    q: str | None = None,
    plan: Plan | None = None,
    is_active: bool | None = None,
    program: Program | None = None,
    sort: UserSort = "newest",
    limit: int = 50,
    offset: int = 0,
) -> AdminUserListOut:
    now = datetime.now(UTC)
    premium = _premium_now(now)

    total_all, active, premium_n = (
        await db.execute(
            select(
                func.count(),
                func.count().filter(User.is_active.is_(True)),
                func.count().filter(premium),
            ).select_from(User)
        )
    ).one()

    filters: list[ColumnElement[bool]] = []
    if q and (term := q.strip()):
        filters.append(
            or_(
                User.name.icontains(term, autoescape=True),
                User.email.icontains(term, autoescape=True),
            )
        )
    if plan is not None:
        filters.append(premium if plan == Plan.premium else ~premium)
    if is_active is not None:
        filters.append(User.is_active.is_(is_active))
    if program is not None:
        filters.append(User.program == program)

    total = (await db.execute(select(func.count()).select_from(User).where(*filters))).scalar_one()

    stmt, saved_n, attempts_n = _users_with_activity()
    order = {
        "newest": User.created_at.desc(),
        "last_login": User.last_login_at.desc().nulls_last(),
        "name": func.lower(User.name),
        "saved": saved_n.desc(),
        "attempts": attempts_n.desc(),
    }[sort]
    rows = (
        await db.execute(
            stmt.where(*filters)
            .order_by(order, User.created_at.desc(), User.id)
            .limit(limit)
            .offset(offset)
        )
    ).all()
    return AdminUserListOut(
        items=[AdminUserSummaryOut(**_summary_fields(u, s, a, now)) for u, s, a in rows],
        total=total,
        has_more=offset + len(rows) < total,
        counts=AdminUserCountsOut(
            total=total_all,
            active=active,
            inactive=total_all - active,
            premium=premium_n,
            free=total_all - premium_n,
        ),
    )


async def _weak_topics_and_wrong_count(
    db: AsyncSession, user_id: uuid.UUID
) -> tuple[list[AdminWeakTopicOut], int]:
    tally: dict[uuid.UUID, list[int]] = defaultdict(lambda: [0, 0])  # topic -> [correct, wrong]
    for ev in await _load_graded_events(db, user_id):
        tally[ev.topic_id][0 if ev.is_correct else 1] += 1

    weakest = sorted(
        (
            (scoring.compute_accuracy(correct, wrong) or 0.0, correct + wrong, topic_id)
            for topic_id, (correct, wrong) in tally.items()
            if wrong and correct + wrong >= WEAK_TOPIC_MIN_ANSWERS
        ),
        key=lambda t: (t[0], -t[1], str(t[2])),
    )[:WEAK_TOPICS_LIMIT]
    wrong_total = sum(wrong for _, wrong in tally.values())
    if not weakest:
        return [], wrong_total

    names = {
        tid: (name, slug)
        for tid, name, slug in (
            await db.execute(
                select(Topic.id, Topic.name, Subject.slug)
                .join(Subject, Topic.subject_id == Subject.id)
                .where(Topic.id.in_([t[2] for t in weakest]))
            )
        ).all()
    }
    return [
        AdminWeakTopicOut(
            topic_id=tid,
            topic_name=names[tid][0],
            subject_slug=names[tid][1],
            attempted=attempted,
            accuracy=accuracy,
        )
        for accuracy, attempted, tid in weakest
    ], wrong_total


def _user_not_found() -> AppError:
    return AppError(404, "user_not_found", "User not found.")


async def get_admin_user_detail(db: AsyncSession, *, user_id: uuid.UUID) -> AdminUserDetailOut:
    stmt, _, _ = _users_with_activity()
    row = (await db.execute(stmt.where(User.id == user_id))).one_or_none()
    if row is None:
        raise _user_not_found()
    user, saved, attempts = row

    saved_by_type = {
        key: n
        for key, n in (
            await db.execute(
                select(Bookmark.item_type, func.count())
                .where(Bookmark.user_id == user_id)
                .group_by(Bookmark.item_type)
            )
        ).all()
    }
    practice_solved = (
        await db.execute(
            select(func.count(PracticeEntry.question_id.distinct()))
            .join(PracticeSession, PracticeEntry.session_id == PracticeSession.id)
            .where(
                PracticeSession.user_id == user_id,
                PracticeEntry.result.in_(
                    [PracticeResult.correct, PracticeResult.wrong, PracticeResult.done]
                ),
            )
        )
    ).scalar_one()
    payments = (
        await db.execute(
            select(PaymentRequest)
            .where(PaymentRequest.user_id == user_id)
            .order_by(PaymentRequest.created_at.desc())
            .limit(RECENT_PAYMENTS_LIMIT)
        )
    ).scalars()
    weak_topics, wrong_answers = await _weak_topics_and_wrong_count(db, user_id)

    return AdminUserDetailOut(
        **_summary_fields(user, saved, attempts, datetime.now(UTC)),
        saved_topics_count=saved_by_type.get(BookmarkItemType.topic, 0),
        saved_terms_count=saved_by_type.get(BookmarkItemType.key_term, 0),
        practice_solved_count=practice_solved,
        wrong_answers_count=wrong_answers,
        payments=[PaymentRequestOut.model_validate(p) for p in payments],
        weak_topics=weak_topics,
    )


async def create_admin_user(
    db: AsyncSession, *, body: AdminCreateUserRequest
) -> AdminUserDetailOut:
    duplicate = AppError(409, "email_already_exists", "An account with this email already exists.")
    if await get_user_by_email(db, body.email) is not None:
        raise duplicate

    now = datetime.now(UTC)
    renews_at = body.plan_renews_at
    if body.duration_days is not None:
        renews_at = now + timedelta(days=body.duration_days)
    user = User(
        name=body.name,
        email=body.email,
        program=body.program,
        plan=body.plan,
        plan_renews_at=renews_at,
        # Google sign-in only links to an existing account when its email is verified.
        email_verified_at=now,
        password_hash=None,
        is_active=True,
    )
    db.add(user)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise duplicate from exc
    return await get_admin_user_detail(db, user_id=user.id)


def _is_protected(user: User, admin: User) -> bool:
    return user.id == admin.id or get_settings().is_admin_email(user.email)


def _apply_plan(user: User, body: AdminUpdateUserRequest, now: datetime) -> None:
    if body.plan == Plan.free:
        user.plan, user.plan_renews_at = Plan.free, None
        return

    if body.duration_days is not None:
        renews_at = extended_expiry(user, body.duration_days, now)
    elif body.plan_renews_at is not None:
        renews_at = body.plan_renews_at
    elif body.clear_plan_expiry:
        renews_at = None
    elif body.plan is None or _effective_plan(user, now) == Plan.premium:
        return  # no plan change requested, or already Premium
    else:
        # Never guess: a missing duration must not silently grant lifetime access.
        raise AppError(400, "plan_duration_required", "Choose how long Premium access should last.")
    user.plan, user.plan_renews_at = Plan.premium, renews_at


async def update_admin_user(
    db: AsyncSession, *, user_id: uuid.UUID, admin: User, body: AdminUpdateUserRequest
) -> AdminUserDetailOut:
    # Locked so two quick "+30 days" clicks add up instead of overwriting each other.
    user = await db.get(User, user_id, with_for_update=True, populate_existing=True)
    if user is None:
        raise _user_not_found()
    if body.is_active is False and _is_protected(user, admin):
        raise AppError(
            400, "cannot_deactivate_admin", "Administrator accounts cannot be deactivated."
        )

    _apply_plan(user, body, datetime.now(UTC))
    if body.name is not None:
        user.name = body.name
    if body.program is not None:
        user.program = body.program
    if body.is_active is not None:
        if user.is_active and not body.is_active:
            await revoke_all_sessions(db, user.id)
        user.is_active = body.is_active
    await db.commit()
    return await get_admin_user_detail(db, user_id=user_id)


async def delete_admin_user(db: AsyncSession, *, user_id: uuid.UUID, admin: User) -> None:
    user = await db.get(User, user_id)
    if user is None:
        raise _user_not_found()
    if _is_protected(user, admin):
        raise AppError(400, "cannot_delete_admin", "Administrator accounts cannot be deleted.")
    # Foreign keys do the cleanup: CASCADE for owned rows, SET NULL for reports and reviews.
    await db.execute(delete(User).where(User.id == user_id))
    await db.commit()


# ---------------------------------------------------------------------------
# Saved questions
# ---------------------------------------------------------------------------

_PREVIEW_COLUMNS = (
    Question.id,
    Question.slug,
    Question.stem,
    Question.difficulty,
    Question.answer_type,
    Exam.id.label("exam_id"),
    Exam.slug.label("exam_slug"),
    Exam.title.label("exam_title"),
    Subject.slug.label("subject_slug"),
    Topic.id.label("topic_id"),
    Topic.slug.label("topic_slug"),
    Topic.name.label("topic_name"),
)


@dataclass(frozen=True)
class QuestionFilters:
    """Subject, topic and exam accept a UUID or a slug."""

    subject: str | None = None
    topic: str | None = None
    exam: str | None = None
    difficulty: Difficulty | None = None

    def clauses(self) -> list[ColumnElement[bool]]:
        out: list[ColumnElement[bool]] = []
        for model, ref in ((Subject, self.subject), (Topic, self.topic), (Exam, self.exam)):
            if ref:
                uid = parse_uuid(ref)
                out.append(model.id == uid if uid else model.slug == ref)
        if self.difficulty is not None:
            out.append(Question.difficulty == self.difficulty)
        return out


def _join_taxonomy(stmt: Select) -> Select:
    """Join the tables behind _PREVIEW_COLUMNS onto a statement that already has Question."""
    return (
        stmt.join(Exam, Question.exam_id == Exam.id)
        .join(Subject, Question.subject_id == Subject.id)
        .join(Topic, Question.topic_id == Topic.id)
    )


async def _load_previews(
    db: AsyncSession, question_ids: set[uuid.UUID]
) -> dict[uuid.UUID, BookmarkQuestionPreviewOut]:
    if not question_ids:
        return {}
    stmt = _join_taxonomy(select(*_PREVIEW_COLUMNS).select_from(Question))
    rows = (await db.execute(stmt.where(Question.id.in_(question_ids)))).mappings()
    return {r["id"]: BookmarkQuestionPreviewOut(**r) for r in rows}


def _graded_answers(question_ids: set[uuid.UUID]) -> Any:
    """Every graded answer to these questions, from submitted attempts and checked practice."""
    return union_all(
        select(
            Attempt.user_id.label("user_id"),
            AttemptAnswer.question_id.label("question_id"),
            AttemptAnswer.is_correct.label("is_correct"),
            func.coalesce(Attempt.submitted_at, AttemptAnswer.updated_at).label("at"),
        )
        .join(Attempt, AttemptAnswer.attempt_id == Attempt.id)
        .where(
            AttemptAnswer.question_id.in_(question_ids),
            Attempt.status == AttemptStatus.submitted,
            AttemptAnswer.is_correct.is_not(None),
        ),
        select(
            PracticeSession.user_id,
            PracticeEntry.question_id,
            PracticeEntry.result == PracticeResult.correct,
            func.coalesce(PracticeEntry.checked_at, PracticeEntry.updated_at),
        )
        .join(PracticeSession, PracticeEntry.session_id == PracticeSession.id)
        .where(
            PracticeEntry.question_id.in_(question_ids),
            PracticeEntry.result.in_([PracticeResult.correct, PracticeResult.wrong]),
        ),
    ).subquery()


async def _hydrate_savers(
    db: AsyncSession, rows: list[tuple[Bookmark, User]]
) -> list[dict[str, Any]]:
    """Fields of AdminQuestionSaverOut, including each student's latest verdict."""
    if not rows:
        return []
    graded = _graded_answers({b.item_id for b, _ in rows})
    latest = {
        (uid, qid): ok
        for uid, qid, ok in (
            await db.execute(
                select(graded.c.user_id, graded.c.question_id, graded.c.is_correct)
                .where(graded.c.user_id.in_({u.id for _, u in rows}))
                .order_by(graded.c.at)  # later answers overwrite earlier ones in the dict
            )
        ).all()
    }
    verdicts: dict[bool | None, StudentResult] = {
        True: "correct",
        False: "wrong",
        None: "unattempted",
    }
    now = datetime.now(UTC)
    return [
        {
            "bookmark_id": b.id,
            "user_id": u.id,
            "user_name": u.name,
            "user_email": u.email,
            "user_plan": _effective_plan(u, now),
            "note": b.note,
            "created_at": b.created_at,
            "student_last_result": verdicts[latest.get((u.id, b.item_id))],
        }
        for b, u in rows
    ]


async def list_admin_saved_questions(
    db: AsyncSession,
    *,
    user_id: uuid.UUID | None = None,
    q: str | None = None,
    filters: QuestionFilters | None = None,
    has_note: bool = False,
    limit: int = 30,
    offset: int = 0,
) -> AdminSavedQuestionListOut:
    """Newest saves first: one student's (user drawer) or everyone's (feed)."""
    where = [Bookmark.item_type == BookmarkItemType.question]
    where += (filters or QuestionFilters()).clauses()
    if user_id is not None:
        if await db.get(User, user_id) is None:
            raise _user_not_found()
        where.append(Bookmark.user_id == user_id)
    if has_note:
        where.append(Bookmark.note.is_not(None))
    if q and (term := q.strip()):
        where.append(
            or_(
                *(
                    col.icontains(term, autoescape=True)
                    for col in (Question.stem, Bookmark.note, User.name, User.email)
                )
            )
        )

    def scoped(stmt: Select) -> Select:
        stmt = stmt.join(User, Bookmark.user_id == User.id).join(
            Question, Bookmark.item_id == Question.id
        )
        return _join_taxonomy(stmt).where(*where)

    total = (await db.execute(scoped(select(func.count()).select_from(Bookmark)))).scalar_one()
    rows = [
        (b, u)
        for b, u in (
            await db.execute(
                scoped(select(Bookmark, User).select_from(Bookmark))
                .order_by(Bookmark.created_at.desc(), Bookmark.id)
                .limit(limit)
                .offset(offset)
            )
        ).all()
    ]
    previews = await _load_previews(db, {b.item_id for b, _ in rows})
    savers = await _hydrate_savers(db, rows)
    return AdminSavedQuestionListOut(
        items=[
            AdminSavedQuestionEntryOut(**fields, question=previews[b.item_id])
            for (b, _), fields in zip(rows, savers, strict=True)
        ],
        total=total,
        has_more=offset + len(rows) < total,
    )


def _saved_since(days: int | None) -> list[ColumnElement[bool]]:
    where: list[ColumnElement[bool]] = [Bookmark.item_type == BookmarkItemType.question]
    if days is not None:
        where.append(Bookmark.created_at >= datetime.now(UTC) - timedelta(days=days))
    return where


async def list_admin_saved_hotspots(
    db: AsyncSession,
    *,
    q: str | None = None,
    filters: QuestionFilters | None = None,
    days: int | None = None,
    limit: int = 20,
    offset: int = 0,
) -> AdminSavedHotspotListOut:
    """Questions ranked by how many students saved them (within the last `days`)."""
    saved_where = _saved_since(days)
    where = [*saved_where, *(filters or QuestionFilters()).clauses()]
    if q and (term := q.strip()):
        where.append(
            or_(
                Question.stem.icontains(term, autoescape=True),
                Topic.name.icontains(term, autoescape=True),
            )
        )

    save_count = func.count().label("save_count")
    last_saved = func.max(Bookmark.created_at).label("last_saved_at")
    grouped = (
        _join_taxonomy(
            select(Bookmark.item_id, save_count, func.count(Bookmark.note), last_saved)
            .select_from(Bookmark)
            .join(Question, Bookmark.item_id == Question.id)
        )
        .where(*where)
        .group_by(Bookmark.item_id)
    )
    total = (await db.execute(select(func.count()).select_from(grouped.subquery()))).scalar_one()
    rows = (
        await db.execute(
            grouped.order_by(save_count.desc(), last_saved.desc(), Bookmark.item_id)
            .limit(limit)
            .offset(offset)
        )
    ).all()
    question_ids = {r[0] for r in rows}
    if not question_ids:
        return AdminSavedHotspotListOut(items=[], total=total, has_more=False)

    previews = await _load_previews(db, question_ids)

    graded = _graded_answers(question_ids)
    wrong_rates = {
        qid: round(wrong / answered * 100, 1)
        for qid, answered, wrong in (
            await db.execute(
                select(
                    graded.c.question_id,
                    func.count(),
                    func.count().filter(graded.c.is_correct.is_(False)),
                ).group_by(graded.c.question_id)
            )
        ).all()
    }

    ranked = (
        select(
            Bookmark.item_id,
            Bookmark.note,
            func.row_number()
            .over(partition_by=Bookmark.item_id, order_by=Bookmark.created_at.desc())
            .label("rn"),
        )
        .where(*saved_where, Bookmark.item_id.in_(question_ids), Bookmark.note.is_not(None))
        .subquery()
    )
    notes: dict[uuid.UUID, list[str]] = defaultdict(list)
    for qid, note in (
        await db.execute(
            select(ranked.c.item_id, ranked.c.note)
            .where(ranked.c.rn <= RECENT_NOTES_PER_QUESTION)
            .order_by(ranked.c.item_id, ranked.c.rn)
        )
    ).all():
        notes[qid].append(note)

    return AdminSavedHotspotListOut(
        items=[
            AdminSavedHotspotItemOut(
                question=previews[qid],
                save_count=saves,
                notes_count=note_count,
                last_saved_at=last,
                wrong_rate=wrong_rates.get(qid),
                recent_notes=notes[qid],
            )
            for qid, saves, note_count, last in rows
        ],
        total=total,
        has_more=offset + len(rows) < total,
    )


async def list_question_savers(
    db: AsyncSession, *, question_id: uuid.UUID, days: int | None = None
) -> AdminQuestionSaversOut:
    preview = (await _load_previews(db, {question_id})).get(question_id)
    if preview is None:
        raise AppError(404, "question_not_found", "Question not found.")
    rows = [
        (b, u)
        for b, u in (
            await db.execute(
                select(Bookmark, User)
                .join(User, Bookmark.user_id == User.id)
                .where(*_saved_since(days), Bookmark.item_id == question_id)
                .order_by(Bookmark.created_at.desc(), Bookmark.id)
            )
        ).all()
    ]
    return AdminQuestionSaversOut(
        question=preview,
        savers=[AdminQuestionSaverOut(**f) for f in await _hydrate_savers(db, rows)],
    )


# ---------------------------------------------------------------------------
# Question reports
# ---------------------------------------------------------------------------


def _report_out(
    report: QuestionReport, user: User | None, question: BookmarkQuestionPreviewOut
) -> AdminQuestionReportOut:
    return AdminQuestionReportOut(
        id=report.id,
        reason=report.reason,
        note=report.note,
        status=report.status,
        admin_note=report.admin_note,
        created_at=report.created_at,
        resolved_at=report.resolved_at,
        user=AdminReportUserOut.model_validate(user) if user else None,
        question=question,
    )


async def list_admin_reports(
    db: AsyncSession, *, status: ReportStatus | None = None, limit: int = 50, offset: int = 0
) -> AdminQuestionReportListOut:
    counts = {
        key: n
        for key, n in (
            await db.execute(
                select(QuestionReport.status, func.count()).group_by(QuestionReport.status)
            )
        ).all()
    }
    stmt = select(QuestionReport, User).outerjoin(User, QuestionReport.user_id == User.id)
    if status is not None:
        stmt = stmt.where(QuestionReport.status == status)
    rows = (
        await db.execute(
            stmt.order_by(QuestionReport.created_at.desc(), QuestionReport.id)
            .limit(limit)
            .offset(offset)
        )
    ).all()
    previews = await _load_previews(db, {r.question_id for r, _ in rows})
    total = counts.get(status, 0) if status is not None else sum(counts.values())
    return AdminQuestionReportListOut(
        items=[_report_out(r, u, previews[r.question_id]) for r, u in rows],
        total=total,
        has_more=offset + len(rows) < total,
        open_count=counts.get("open", 0),
        resolved_count=counts.get("resolved", 0),
    )


async def update_admin_report(
    db: AsyncSession, *, report_id: uuid.UUID, admin: User, body: AdminUpdateReportRequest
) -> AdminQuestionReportOut:
    report = await db.get(QuestionReport, report_id)
    if report is None:
        raise AppError(404, "report_not_found", "Report not found.")
    if report.status != body.status:
        resolved = body.status == "resolved"
        report.status = body.status
        report.resolved_at = datetime.now(UTC) if resolved else None
        report.resolved_by_id = admin.id if resolved else None
    if "admin_note" in body.model_fields_set:
        report.admin_note = body.admin_note
    await db.commit()
    user = await db.get(User, report.user_id) if report.user_id else None
    previews = await _load_previews(db, {report.question_id})
    return _report_out(report, user, previews[report.question_id])
