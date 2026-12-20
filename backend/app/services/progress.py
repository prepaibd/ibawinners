"""Progress analytics service: overview, Asia/Dhaka (UTC+6) streaks, and topic mastery."""

from __future__ import annotations

import uuid
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from typing import Literal
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.content import Exam, Question
from app.models.practice import (
    Attempt,
    AttemptAnswer,
    AttemptStatus,
    PracticeEntry,
    PracticeResult,
    PracticeSession,
)
from app.models.taxonomy import Module, Subject, Topic
from app.models.user import Program, User
from app.schemas.practice import (
    ProgressOverviewOut,
    ProgressStreakOut,
    SubjectProgressOut,
    TopicProgressOut,
)
from app.services import attempts as attempts_service
from app.services import scoring
from app.services.taxonomy import resolve_module_id, resolve_subject_id

DHAKA_TZ = ZoneInfo("Asia/Dhaka")
WEAK_TOPIC_MIN_ATTEMPTS = 3
WEAK_TOPICS_LIMIT = 8
RECENT_ATTEMPTS_LIMIT = 5

TopicSort = Literal["order", "accuracy_asc", "accuracy_desc", "attempted_desc", "recent"]


def compute_streak(
    timestamps: list[datetime], *, now: datetime | None = None
) -> ProgressStreakOut:
    """Compute current/longest daily study streaks using Asia/Dhaka (UTC+6) calendar dates."""
    if not timestamps:
        return ProgressStreakOut(
            timezone="Asia/Dhaka",
            current_days=0,
            longest_days=0,
            active_days_last_30=0,
            last_active_date=None,
        )

    dhaka_dates = sorted({ts.astimezone(DHAKA_TZ).date() for ts in timestamps})
    date_set = set(dhaka_dates)
    today = (now or datetime.now(UTC)).astimezone(DHAKA_TZ).date()
    window_start = today - timedelta(days=29)

    active_last_30 = sum(1 for d in dhaka_dates if window_start <= d <= today)

    # Longest consecutive run across all recorded dates
    longest = 1
    run = 1
    for prev, curr in zip(dhaka_dates, dhaka_dates[1:], strict=False):
        if curr == prev + timedelta(days=1):
            run += 1
            if run > longest:
                longest = run
        else:
            run = 1

    # Current streak: active today or yesterday keeps the streak alive
    current = 0
    cursor: date | None = None
    if today in date_set:
        cursor = today
    elif (today - timedelta(days=1)) in date_set:
        cursor = today - timedelta(days=1)

    while cursor is not None and cursor in date_set:
        current += 1
        cursor = cursor - timedelta(days=1)

    return ProgressStreakOut(
        timezone="Asia/Dhaka",
        current_days=current,
        longest_days=longest,
        active_days_last_30=active_last_30,
        last_active_date=dhaka_dates[-1],
    )


def _mastery_level(
    attempted: int, accuracy: float | None
) -> Literal["unstarted", "needs_work", "developing", "strong"]:
    if attempted == 0 or accuracy is None:
        return "unstarted"
    if accuracy < 50.0:
        return "needs_work"
    if accuracy < 80.0:
        return "developing"
    return "strong"


@dataclass
class _GradedEvent:
    question_id: uuid.UUID
    subject_id: uuid.UUID
    topic_id: uuid.UUID
    is_correct: bool
    occurred_at: datetime


@dataclass
class _BucketAgg:
    attempted: int = 0
    correct: int = 0
    wrong: int = 0
    unique_qids: set[uuid.UUID] = field(default_factory=set)
    unique_correct_qids: set[uuid.UUID] = field(default_factory=set)
    last_practiced_at: datetime | None = None

    def record(self, ev: _GradedEvent) -> None:
        self.attempted += 1
        self.unique_qids.add(ev.question_id)
        if ev.is_correct:
            self.correct += 1
            self.unique_correct_qids.add(ev.question_id)
        else:
            self.wrong += 1
        if self.last_practiced_at is None or ev.occurred_at > self.last_practiced_at:
            self.last_practiced_at = ev.occurred_at


async def _load_graded_events(
    db: AsyncSession,
    user_id: uuid.UUID,
    *,
    program: Program | None = None,
) -> list[_GradedEvent]:
    """Load all graded answers from submitted timed attempts AND checked untimed practice."""
    attempt_stmt = (
        select(
            AttemptAnswer.question_id,
            Question.subject_id,
            Question.topic_id,
            AttemptAnswer.is_correct,
            func.coalesce(Attempt.submitted_at, AttemptAnswer.updated_at),
        )
        .join(Attempt, AttemptAnswer.attempt_id == Attempt.id)
        .join(Question, AttemptAnswer.question_id == Question.id)
        .where(
            Attempt.user_id == user_id,
            Attempt.status == AttemptStatus.submitted,
            AttemptAnswer.is_correct.is_not(None),
        )
    )
    if program is not None:
        attempt_stmt = attempt_stmt.join(Exam, Question.exam_id == Exam.id).where(
            Exam.program == program
        )

    practice_stmt = (
        select(
            PracticeEntry.question_id,
            Question.subject_id,
            Question.topic_id,
            PracticeEntry.result,
            func.coalesce(PracticeEntry.checked_at, PracticeEntry.updated_at),
        )
        .join(PracticeSession, PracticeEntry.session_id == PracticeSession.id)
        .join(Question, PracticeEntry.question_id == Question.id)
        .where(
            PracticeSession.user_id == user_id,
            PracticeEntry.result.in_([PracticeResult.correct, PracticeResult.wrong]),
        )
    )
    if program is not None:
        practice_stmt = practice_stmt.join(Exam, Question.exam_id == Exam.id).where(
            Exam.program == program
        )

    events: list[_GradedEvent] = []
    for qid, sid, tid, is_corr, ts in (await db.execute(attempt_stmt)).all():
        events.append(
            _GradedEvent(
                question_id=qid,
                subject_id=sid,
                topic_id=tid,
                is_correct=bool(is_corr),
                occurred_at=ts,
            )
        )
    for qid, sid, tid, res, ts in (await db.execute(practice_stmt)).all():
        events.append(
            _GradedEvent(
                question_id=qid,
                subject_id=sid,
                topic_id=tid,
                is_correct=(res == PracticeResult.correct),
                occurred_at=ts,
            )
        )
    return events


async def _load_activity_timestamps(db: AsyncSession, user_id: uuid.UUID) -> list[datetime]:
    attempt_ts = (
        (
            await db.execute(
                select(Attempt.submitted_at).where(
                    Attempt.user_id == user_id,
                    Attempt.status == AttemptStatus.submitted,
                    Attempt.submitted_at.is_not(None),
                )
            )
        )
        .scalars()
        .all()
    )
    practice_ts = (
        (
            await db.execute(
                select(PracticeEntry.checked_at)
                .join(PracticeSession, PracticeEntry.session_id == PracticeSession.id)
                .where(
                    PracticeSession.user_id == user_id,
                    PracticeEntry.checked_at.is_not(None),
                )
            )
        )
        .scalars()
        .all()
    )
    return [ts for ts in (*attempt_ts, *practice_ts) if ts is not None]


def _build_topic_progress(
    topic: Topic,
    subject_slug: str,
    module_slug: str,
    bank_count: int,
    agg: _BucketAgg | None,
) -> TopicProgressOut:
    attempted = agg.attempted if agg else 0
    correct = agg.correct if agg else 0
    wrong = agg.wrong if agg else 0
    unique_attempted = len(agg.unique_qids) if agg else 0
    unique_correct = len(agg.unique_correct_qids) if agg else 0
    accuracy = scoring.compute_accuracy(correct, wrong)
    coverage = round((unique_attempted / bank_count) * 100.0, 1) if bank_count > 0 else 0.0
    return TopicProgressOut(
        topic_id=topic.id,
        topic_slug=topic.slug,
        topic_name=topic.name,
        subject_id=topic.subject_id,
        subject_slug=subject_slug,
        module_id=topic.module_id,
        module_slug=module_slug,
        study_only=topic.study_only,
        total_questions=bank_count,
        attempted=attempted,
        unique_attempted=unique_attempted,
        unique_correct=unique_correct,
        correct=correct,
        wrong=wrong,
        accuracy=accuracy,
        coverage=min(coverage, 100.0),
        mastery_level=_mastery_level(attempted, accuracy),
        last_practiced_at=agg.last_practiced_at if agg else None,
    )


async def get_progress_overview(db: AsyncSession, user: User) -> ProgressOverviewOut:
    # Grade timed attempts whose deadline passed, so stats and "Recent Attempts" are current.
    await attempts_service.finalize_expired_attempts(db, user.id)
    events = await _load_graded_events(db, user.id)
    activity_ts = await _load_activity_timestamps(db, user.id)
    streak = compute_streak(activity_ts)

    total_answered = len(events)
    total_correct = sum(1 for e in events if e.is_correct)
    total_wrong = total_answered - total_correct
    unique_qids = {e.question_id for e in events}
    unique_correct_qids = {e.question_id for e in events if e.is_correct}

    by_subject_agg: dict[uuid.UUID, _BucketAgg] = defaultdict(_BucketAgg)
    by_topic_agg: dict[uuid.UUID, _BucketAgg] = defaultdict(_BucketAgg)
    for ev in events:
        by_subject_agg[ev.subject_id].record(ev)
        by_topic_agg[ev.topic_id].record(ev)

    subjects = list((await db.execute(select(Subject).order_by(Subject.order))).scalars().all())
    by_subject = [
        SubjectProgressOut(
            subject_id=s.id,
            subject_slug=s.slug,
            subject_name=s.name,
            total_questions=s.question_count,
            attempted=by_subject_agg[s.id].attempted if s.id in by_subject_agg else 0,
            unique_attempted=(
                len(by_subject_agg[s.id].unique_qids) if s.id in by_subject_agg else 0
            ),
            correct=by_subject_agg[s.id].correct if s.id in by_subject_agg else 0,
            wrong=by_subject_agg[s.id].wrong if s.id in by_subject_agg else 0,
            accuracy=(
                scoring.compute_accuracy(
                    by_subject_agg[s.id].correct, by_subject_agg[s.id].wrong
                )
                if s.id in by_subject_agg
                else None
            ),
        )
        for s in subjects
    ]

    # Weak topics (>= 3 graded attempts), sorted weakest accuracy first
    weak_topic_ids = [
        tid for tid, agg in by_topic_agg.items() if agg.attempted >= WEAK_TOPIC_MIN_ATTEMPTS
    ]
    weak_topics: list[TopicProgressOut] = []
    if weak_topic_ids:
        topic_rows = (
            await db.execute(
                select(Topic, Subject.slug, Module.slug)
                .join(Subject, Topic.subject_id == Subject.id)
                .join(Module, Topic.module_id == Module.id)
                .where(Topic.id.in_(weak_topic_ids))
            )
        ).all()
        for t, sslug, mslug in topic_rows:
            weak_topics.append(
                _build_topic_progress(t, sslug, mslug, t.question_count, by_topic_agg[t.id])
            )
        weak_topics.sort(
            key=lambda tp: (
                tp.accuracy if tp.accuracy is not None else 101.0,
                -tp.attempted,
                tp.topic_name,
            )
        )
        weak_topics = weak_topics[:WEAK_TOPICS_LIMIT]

    # Submitted attempt totals & recent attempts
    stats_row = (
        await db.execute(
            select(
                func.count(Attempt.id),
                func.coalesce(func.sum(Attempt.time_used_sec), 0),
            ).where(Attempt.user_id == user.id, Attempt.status == AttemptStatus.submitted)
        )
    ).one()
    submitted_count = int(stats_row[0])
    total_time_sec = int(stats_row[1])

    recent_rows = list(
        (
            await db.execute(
                select(Attempt)
                .where(Attempt.user_id == user.id)
                .order_by(Attempt.started_at.desc())
                .limit(RECENT_ATTEMPTS_LIMIT)
            )
        )
        .scalars()
        .all()
    )

    return ProgressOverviewOut(
        total_answered=total_answered,
        total_correct=total_correct,
        total_wrong=total_wrong,
        unique_questions_solved=len(unique_qids),
        unique_questions_correct=len(unique_correct_qids),
        accuracy=scoring.compute_accuracy(total_correct, total_wrong),
        submitted_attempts_count=submitted_count,
        total_time_sec=total_time_sec,
        streak=streak,
        by_subject=by_subject,
        weak_topics=weak_topics,
        recent_attempts=[attempts_service.serialize_attempt_summary(a) for a in recent_rows],
    )


async def get_topic_progress(
    db: AsyncSession,
    user: User,
    *,
    subject_ref: str | None = None,
    module_ref: str | None = None,
    program: Program | None = None,
    include_study_only: bool = False,
    attempted_only: bool = False,
    sort: TopicSort = "order",
) -> list[TopicProgressOut]:
    stmt = (
        select(Topic, Subject.slug, Module.slug)
        .join(Subject, Topic.subject_id == Subject.id)
        .join(Module, Topic.module_id == Module.id)
        .order_by(Subject.order, Module.order, Topic.order)
    )
    if subject_ref:
        sid = await resolve_subject_id(db, subject_ref)
        stmt = stmt.where(Topic.subject_id == sid)
    if module_ref:
        mid = await resolve_module_id(db, module_ref)
        stmt = stmt.where(Topic.module_id == mid)
    if not include_study_only:
        stmt = stmt.where(Topic.study_only.is_(False))

    topic_rows = (await db.execute(stmt)).all()
    if not topic_rows:
        return []

    program_counts: dict[uuid.UUID, int] = {}
    if program is not None:
        pc_stmt = (
            select(Question.topic_id, func.count(Question.id))
            .join(Exam, Question.exam_id == Exam.id)
            .where(Exam.program == program, Exam.is_published.is_(True))
            .group_by(Question.topic_id)
        )
        program_counts = {tid: int(cnt) for tid, cnt in (await db.execute(pc_stmt)).all()}

    events = await _load_graded_events(db, user.id, program=program)
    by_topic_agg: dict[uuid.UUID, _BucketAgg] = defaultdict(_BucketAgg)
    for ev in events:
        by_topic_agg[ev.topic_id].record(ev)

    items: list[TopicProgressOut] = []
    for t, sslug, mslug in topic_rows:
        agg = by_topic_agg.get(t.id)
        if attempted_only and (agg is None or agg.attempted == 0):
            continue
        bank_count = program_counts.get(t.id, 0) if program is not None else t.question_count
        items.append(_build_topic_progress(t, sslug, mslug, bank_count, agg))

    if sort == "accuracy_asc":
        items.sort(
            key=lambda x: (
                x.accuracy is None,
                x.accuracy if x.accuracy is not None else 101.0,
                -x.attempted,
                x.topic_name,
            )
        )
    elif sort == "accuracy_desc":
        items.sort(
            key=lambda x: (
                x.accuracy is None,
                -(x.accuracy if x.accuracy is not None else -1.0),
                -x.attempted,
                x.topic_name,
            )
        )
    elif sort == "attempted_desc":
        items.sort(key=lambda x: (-x.attempted, x.topic_name))
    elif sort == "recent":
        epoch = datetime(1970, 1, 1, tzinfo=UTC)
        items.sort(
            key=lambda x: (
                x.last_practiced_at is None,
                -(x.last_practiced_at or epoch).timestamp(),
                x.topic_name,
            )
        )

    return items
