"""Timed attempts lifecycle: start/resume, autosave, atomic submit, review, abandon, history."""

from __future__ import annotations

import random
import uuid
from collections import defaultdict
from datetime import UTC, datetime, timedelta

from sqlalchemy import Select, func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.core.ids import parse_uuid
from app.models.content import (
    DEFAULT_MARKING_SCHEME,
    AccessTier,
    AnswerType,
    Exam,
    Question,
    QuestionGroup,
    QuestionStatus,
    QuestionTag,
    Section,
    Solution,
)
from app.models.practice import Attempt, AttemptAnswer, AttemptKind, AttemptStatus
from app.models.taxonomy import Subject, Topic
from app.models.user import Plan, User
from app.schemas.common import PaginatedResponse
from app.schemas.content import MarkingSchemeOut
from app.schemas.practice import (
    AttemptActiveOut,
    AttemptAnswerReviewOut,
    AttemptAnswerStateOut,
    AttemptAnswerUpsertIn,
    AttemptBreakdownsOut,
    AttemptReviewItemOut,
    AttemptReviewOut,
    AttemptSummaryOut,
    ExamAttemptSummaryOut,
    ReviewGroupOut,
    SaveAttemptAnswersOut,
    SaveAttemptAnswersRequest,
    ScoreBreakdownOut,
    StartAttemptRequest,
    SubmitAttemptRequest,
)
from app.services import content as content_service
from app.services import scoring
from app.services.taxonomy import (
    resolve_module_id,
    resolve_subject_id,
    resolve_subtopic,
    resolve_subtopic_id,
    resolve_topic,
)


def serialize_attempt_summary(attempt: Attempt) -> AttemptSummaryOut:
    accuracy: float | None = None
    if attempt.correct_count is not None and attempt.wrong_count is not None:
        accuracy = scoring.compute_accuracy(attempt.correct_count, attempt.wrong_count)
    return AttemptSummaryOut(
        id=attempt.id,
        kind=attempt.kind,
        status=attempt.status,
        title=attempt.title,
        subtitle=attempt.subtitle,
        exam_id=attempt.exam_id,
        section_id=attempt.section_id,
        topic_id=attempt.topic_id,
        subtopic_id=attempt.subtopic_id,
        source_attempt_id=attempt.source_attempt_id,
        question_count=len(attempt.question_ids or []),
        duration_sec=attempt.duration_sec,
        current_index=attempt.current_index,
        started_at=attempt.started_at,
        expires_at=attempt.expires_at,
        submitted_at=attempt.submitted_at,
        time_used_sec=attempt.time_used_sec,
        score_total=float(attempt.score_total) if attempt.score_total is not None else None,
        score_max=float(attempt.score_max) if attempt.score_max is not None else None,
        correct_count=attempt.correct_count,
        wrong_count=attempt.wrong_count,
        blank_count=attempt.blank_count,
        unscored_count=attempt.unscored_count,
        accuracy=accuracy,
    )


def _question_uuids(attempt: Attempt) -> list[uuid.UUID]:
    return [uuid.UUID(q) for q in (attempt.question_ids or [])]


async def _load_ordered_questions(
    db: AsyncSession, qids: list[uuid.UUID]
) -> list[Question]:
    if not qids:
        return []
    rows = (await db.execute(select(Question).where(Question.id.in_(qids)))).scalars().all()
    by_id = {q.id: q for q in rows}
    return [by_id[qid] for qid in qids if qid in by_id]


async def _load_groups_in_question_order(
    db: AsyncSession, questions: list[Question]
) -> tuple[list[QuestionGroup], dict[uuid.UUID, list[uuid.UUID]]]:
    seen_group_ids: list[uuid.UUID] = []
    qids_by_group: dict[uuid.UUID, list[uuid.UUID]] = defaultdict(list)
    for q in questions:
        if q.group_id not in qids_by_group:
            seen_group_ids.append(q.group_id)
        qids_by_group[q.group_id].append(q.id)

    if not seen_group_ids:
        return [], {}
    groups = (
        (await db.execute(select(QuestionGroup).where(QuestionGroup.id.in_(seen_group_ids))))
        .scalars()
        .all()
    )
    by_id = {g.id: g for g in groups}
    ordered = [by_id[gid] for gid in seen_group_ids if gid in by_id]
    return ordered, qids_by_group


async def _build_active_attempt(db: AsyncSession, attempt: Attempt) -> AttemptActiveOut:
    """Build active attempt response — NEVER joins `Solution` or exposes `group.solution`."""
    qids = _question_uuids(attempt)
    questions = await _load_ordered_questions(db, qids)
    ordered_groups, qids_by_group = await _load_groups_in_question_order(db, questions)

    ans_rows = (
        (await db.execute(select(AttemptAnswer).where(AttemptAnswer.attempt_id == attempt.id)))
        .scalars()
        .all()
    )
    answers_map = {
        str(a.question_id): AttemptAnswerStateOut(
            question_id=a.question_id,
            selected_options=list(a.selected_options or []),
            answer_text=a.answer_text,
            is_flagged=a.is_flagged,
            time_spent_sec=a.time_spent_sec,
            updated_at=a.updated_at,
        )
        for a in ans_rows
    }

    return AttemptActiveOut(
        id=attempt.id,
        kind=attempt.kind,
        status=attempt.status,
        title=attempt.title,
        subtitle=attempt.subtitle,
        exam_id=attempt.exam_id,
        section_id=attempt.section_id,
        topic_id=attempt.topic_id,
        subtopic_id=attempt.subtopic_id,
        source_attempt_id=attempt.source_attempt_id,
        question_ids=[q.id for q in questions],
        marking_scheme=MarkingSchemeOut.model_validate(attempt.marking_scheme),
        duration_sec=attempt.duration_sec,
        current_index=attempt.current_index,
        started_at=attempt.started_at,
        expires_at=attempt.expires_at,
        created_at=attempt.created_at,
        updated_at=attempt.updated_at,
        groups=[
            content_service._serialize_group(g, qids_by_group.get(g.id, []))
            for g in ordered_groups
        ],
        questions=[content_service._serialize_question(q) for q in questions],
        answers=answers_map,
    )


async def _load_scoring_context(
    db: AsyncSession, questions: list[Question]
) -> tuple[
    dict[uuid.UUID, Solution],
    dict[uuid.UUID, Subject],
    dict[uuid.UUID, Section],
    dict[uuid.UUID, Topic],
]:
    if not questions:
        return {}, {}, {}, {}
    qids = [q.id for q in questions]
    subj_ids = {q.subject_id for q in questions}
    sec_ids = {q.section_id for q in questions}
    topic_ids = {q.topic_id for q in questions}

    sols = (
        (await db.execute(select(Solution).where(Solution.question_id.in_(qids)))).scalars().all()
    )
    subjects = (
        (await db.execute(select(Subject).where(Subject.id.in_(subj_ids)))).scalars().all()
    )
    sections = (
        (await db.execute(select(Section).where(Section.id.in_(sec_ids)))).scalars().all()
    )
    topics = (await db.execute(select(Topic).where(Topic.id.in_(topic_ids)))).scalars().all()

    return (
        {s.question_id: s for s in sols},
        {s.id: s for s in subjects},
        {s.id: s for s in sections},
        {t.id: t for t in topics},
    )


def _to_breakdown_out(rows: list[scoring.BreakdownRow]) -> list[ScoreBreakdownOut]:
    return [
        ScoreBreakdownOut(
            id=r.id,
            slug=r.slug,
            name=r.name,
            total=r.total,
            correct=r.correct,
            wrong=r.wrong,
            blank=r.blank,
            unscored=r.unscored,
            score=float(r.score),
            max_score=float(r.max_score),
            accuracy=r.accuracy,
        )
        for r in rows
    ]


async def _build_attempt_review(db: AsyncSession, attempt: Attempt) -> AttemptReviewOut:
    qids = _question_uuids(attempt)
    questions = await _load_ordered_questions(db, qids)
    ordered_groups, qids_by_group = await _load_groups_in_question_order(db, questions)
    group_by_id = {g.id: g for g in ordered_groups}

    sol_by_qid, subj_by_id, sec_by_id, topic_by_id = await _load_scoring_context(db, questions)

    ans_rows = (
        (await db.execute(select(AttemptAnswer).where(AttemptAnswer.attempt_id == attempt.id)))
        .scalars()
        .all()
    )
    ans_by_qid = {a.question_id: a for a in ans_rows}

    scheme = scoring.MarkingScheme.from_dict(attempt.marking_scheme)
    q_inputs = [
        scoring.QuestionToScore(
            question_id=q.id,
            status=q.status,
            answer_type=q.answer_type,
            marks=q.marks,
            correct_options=list(sol_by_qid[q.id].correct_options) if q.id in sol_by_qid else [],
            answer_text=sol_by_qid[q.id].answer_text if q.id in sol_by_qid else None,
            subject_id=q.subject_id,
            subject_slug=subj_by_id[q.subject_id].slug if q.subject_id in subj_by_id else None,
            subject_name=subj_by_id[q.subject_id].name if q.subject_id in subj_by_id else None,
            section_id=q.section_id,
            section_label=(
                sec_by_id[q.section_id].label or f"Section {sec_by_id[q.section_id].section_no}"
                if q.section_id in sec_by_id
                else None
            ),
            topic_id=q.topic_id,
            topic_slug=topic_by_id[q.topic_id].slug if q.topic_id in topic_by_id else None,
            topic_name=topic_by_id[q.topic_id].name if q.topic_id in topic_by_id else None,
        )
        for q in questions
    ]
    user_answers = {
        qid: scoring.UserAnswer(
            selected_options=list(a.selected_options or []),
            answer_text=a.answer_text,
        )
        for qid, a in ans_by_qid.items()
    }
    grade = scoring.score_attempt(q_inputs, user_answers, scheme)

    review_groups = [
        ReviewGroupOut(
            **content_service._serialize_group(g, qids_by_group.get(g.id, [])).model_dump(),
            solution=content_service.serialize_group_solution(g),
        )
        for g in ordered_groups
    ]

    items: list[AttemptReviewItemOut] = []
    for q in questions:
        ans = ans_by_qid.get(q.id)
        qgrade = grade.grades[q.id]
        sol = sol_by_qid.get(q.id)
        grp = group_by_id.get(q.group_id)
        items.append(
            AttemptReviewItemOut(
                question=content_service._serialize_question(q),
                answer=AttemptAnswerReviewOut(
                    question_id=q.id,
                    selected_options=list(ans.selected_options or []) if ans else [],
                    answer_text=ans.answer_text if ans else None,
                    is_flagged=ans.is_flagged if ans else False,
                    time_spent_sec=ans.time_spent_sec if ans else 0,
                    is_correct=qgrade.is_correct,
                    marks_awarded=float(qgrade.marks_awarded),
                    outcome=qgrade.outcome,
                ),
                solution=content_service.serialize_solution(sol, q.slug) if sol else None,
                group_solution=content_service.serialize_group_solution(grp),
            )
        )

    summary = serialize_attempt_summary(attempt)
    return AttemptReviewOut(
        **summary.model_dump(),
        question_ids=[q.id for q in questions],
        marking_scheme=MarkingSchemeOut.model_validate(attempt.marking_scheme),
        groups=review_groups,
        items=items,
        breakdowns=AttemptBreakdownsOut(
            by_subject=_to_breakdown_out(grade.by_subject),
            by_section=_to_breakdown_out(grade.by_section),
            by_topic=_to_breakdown_out(grade.by_topic),
        ),
    )


async def _find_in_progress_attempt(
    db: AsyncSession,
    user_id: uuid.UUID,
    kind: AttemptKind,
    *,
    exam_id: uuid.UUID | None = None,
    section_id: uuid.UUID | None = None,
    topic_id: uuid.UUID | None = None,
    subtopic_id: uuid.UUID | None = None,
) -> Attempt | None:
    stmt = (
        select(Attempt)
        .where(
            Attempt.user_id == user_id,
            Attempt.kind == kind,
            Attempt.status == AttemptStatus.in_progress,
        )
        .order_by(Attempt.started_at.desc())
        .limit(1)
    )
    await finalize_expired_attempts(db, user_id)
    if exam_id is not None:
        stmt = stmt.where(Attempt.exam_id == exam_id)
    if section_id is not None:
        stmt = stmt.where(Attempt.section_id == section_id)
    if topic_id is not None:
        stmt = stmt.where(Attempt.topic_id == topic_id)
    if subtopic_id is not None:
        stmt = stmt.where(Attempt.subtopic_id == subtopic_id)
    return (await db.execute(stmt)).scalar_one_or_none()


def _accessible_published_questions_stmt(user: User) -> Select[tuple[uuid.UUID]]:
    stmt = (
        select(Question.id)
        .join(Exam, Question.exam_id == Exam.id)
        .where(Exam.is_published.is_(True))
    )
    if user.plan != Plan.premium:
        stmt = stmt.where(Exam.access == AccessTier.free)
    return stmt


async def _resolve_question_refs_for_custom(
    db: AsyncSession, user: User, refs: list[str]
) -> list[uuid.UUID]:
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
    if not conditions:
        return []

    stmt = (
        select(Question, Exam)
        .join(Exam, Question.exam_id == Exam.id)
        .where(Exam.is_published.is_(True))
    )
    if len(conditions) == 2:
        stmt = stmt.where(conditions[0] | conditions[1])
    else:
        stmt = stmt.where(conditions[0])

    rows = (await db.execute(stmt)).all()
    by_id: dict[uuid.UUID, tuple[Question, Exam]] = {q.id: (q, e) for q, e in rows}
    by_slug: dict[str, tuple[Question, Exam]] = {q.slug: (q, e) for q, e in rows}

    ordered: list[uuid.UUID] = []
    seen: set[uuid.UUID] = set()
    for ref in refs:
        uid = parse_uuid(ref)
        pair = by_id.get(uid) if uid is not None else by_slug.get(ref)
        if pair is None:
            raise AppError(404, "question_not_found", f"Question '{ref}' was not found.")
        q, exam = pair
        content_service._check_exam_access(exam, user)
        if q.id not in seen:
            seen.add(q.id)
            ordered.append(q.id)
    return ordered


async def start_attempt(
    db: AsyncSession, user: User, body: StartAttemptRequest
) -> AttemptActiveOut:
    exam_id: uuid.UUID | None = None
    section_id: uuid.UUID | None = None
    topic_id: uuid.UUID | None = None
    subtopic_id: uuid.UUID | None = None
    source_attempt_id: uuid.UUID | None = None
    default_title: str
    default_subtitle: str | None = None
    default_duration_sec: int | None = None
    default_scheme: dict = dict(DEFAULT_MARKING_SCHEME)
    qids: list[uuid.UUID] = []

    if body.kind == AttemptKind.exam:
        if not body.exam:
            raise AppError(400, "exam_required", "Field 'exam' is required for exam attempts.")
        exam = await content_service._resolve_exam(db, body.exam)
        content_service._check_exam_access(exam, user)
        exam_id = exam.id
        if body.resume:
            existing = await _find_in_progress_attempt(
                db, user.id, AttemptKind.exam, exam_id=exam.id
            )
            if existing is not None:
                return await _build_active_attempt(db, existing)
        qids = list(
            (
                await db.execute(
                    select(Question.id)
                    .where(Question.exam_id == exam.id)
                    .order_by(Question.order)
                )
            )
            .scalars()
            .all()
        )
        default_title = exam.title
        default_subtitle = f"{exam.program_name} · {exam.session}"
        default_duration_sec = exam.duration_min * 60
        default_scheme = dict(exam.marking_scheme)

    elif body.kind == AttemptKind.section:
        if not body.section:
            raise AppError(
                400, "section_required", "Field 'section' is required for section attempts."
            )
        section = await content_service.resolve_section(db, body.section)
        exam = await db.get(Exam, section.exam_id)
        if exam is None or not exam.is_published:
            raise AppError(404, "section_not_found", f"Section '{body.section}' was not found.")
        content_service._check_exam_access(exam, user)
        exam_id = exam.id
        section_id = section.id
        if body.resume:
            existing = await _find_in_progress_attempt(
                db, user.id, AttemptKind.section, section_id=section.id
            )
            if existing is not None:
                return await _build_active_attempt(db, existing)
        qids = list(
            (
                await db.execute(
                    select(Question.id)
                    .where(Question.section_id == section.id)
                    .order_by(Question.order)
                )
            )
            .scalars()
            .all()
        )
        default_title = section.label or f"Section {section.section_no}"
        default_subtitle = exam.title
        total_q = max(exam.question_count, len(qids), 1)
        default_duration_sec = max(60, round(exam.duration_min * 60 * len(qids) / total_q))
        default_scheme = dict(exam.marking_scheme)

    elif body.kind == AttemptKind.topic:
        if not body.topic:
            raise AppError(400, "topic_required", "Field 'topic' is required for topic attempts.")
        topic = await resolve_topic(db, body.topic)
        topic_id = topic.id
        if body.resume:
            existing = await _find_in_progress_attempt(
                db, user.id, AttemptKind.topic, topic_id=topic.id
            )
            if existing is not None:
                return await _build_active_attempt(db, existing)
        stmt = _accessible_published_questions_stmt(user)
        if body.include_secondary:
            tag_subq = select(QuestionTag.question_id).where(QuestionTag.topic_id == topic.id)
            stmt = stmt.where(Question.id.in_(tag_subq))
        else:
            stmt = stmt.where(Question.topic_id == topic.id)
        stmt = stmt.order_by(*content_service.exam_chronological_order(), Question.order)
        qids = list((await db.execute(stmt)).scalars().all())
        if not qids and user.plan != Plan.premium:
            # Distinguish premium-only topic from genuinely empty topic
            any_q = (
                await db.execute(
                    select(Question.id)
                    .join(Exam, Question.exam_id == Exam.id)
                    .where(Exam.is_published.is_(True), Question.topic_id == topic.id)
                    .limit(1)
                )
            ).scalar_one_or_none()
            if any_q is not None:
                raise AppError(403, "premium_required", "These questions require a Premium plan.")
        if body.shuffle:
            random.shuffle(qids)
        if body.limit is not None:
            qids = qids[: body.limit]
        default_title = topic.name
        default_subtitle = "Topic Drill"
        default_duration_sec = max(60, len(qids) * 60) if qids else None

    elif body.kind == AttemptKind.subtopic:
        if not body.subtopic:
            raise AppError(
                400, "subtopic_required", "Field 'subtopic' is required for subtopic attempts."
            )
        subtopic = await resolve_subtopic(db, body.subtopic)
        topic_id = subtopic.topic_id
        subtopic_id = subtopic.id
        if body.resume:
            existing = await _find_in_progress_attempt(
                db, user.id, AttemptKind.subtopic, subtopic_id=subtopic.id
            )
            if existing is not None:
                return await _build_active_attempt(db, existing)
        stmt = (
            _accessible_published_questions_stmt(user)
            .where(Question.subtopic_id == subtopic.id)
            .order_by(*content_service.exam_chronological_order(), Question.order)
        )
        qids = list((await db.execute(stmt)).scalars().all())
        if not qids and user.plan != Plan.premium:
            any_q = (
                await db.execute(
                    select(Question.id)
                    .join(Exam, Question.exam_id == Exam.id)
                    .where(Exam.is_published.is_(True), Question.subtopic_id == subtopic.id)
                    .limit(1)
                )
            ).scalar_one_or_none()
            if any_q is not None:
                raise AppError(403, "premium_required", "These questions require a Premium plan.")
        if body.shuffle:
            random.shuffle(qids)
        if body.limit is not None:
            qids = qids[: body.limit]
        default_title = subtopic.name
        default_subtitle = "Subtopic Drill"
        default_duration_sec = max(60, len(qids) * 60) if qids else None

    elif body.kind == AttemptKind.custom:
        if body.question_ids:
            qids = await _resolve_question_refs_for_custom(db, user, body.question_ids)
        elif body.filters is not None:
            f = body.filters
            stmt = _accessible_published_questions_stmt(user)
            if f.program is not None:
                stmt = stmt.where(Exam.program == f.program)
            if f.subject:
                stmt = stmt.where(Question.subject_id == await resolve_subject_id(db, f.subject))
            if f.module:
                stmt = stmt.where(Question.module_id == await resolve_module_id(db, f.module))
            if f.topic:
                t = await resolve_topic(db, f.topic)
                if f.include_secondary:
                    tag_subq = select(QuestionTag.question_id).where(QuestionTag.topic_id == t.id)
                    stmt = stmt.where(Question.id.in_(tag_subq))
                else:
                    stmt = stmt.where(Question.topic_id == t.id)
            if f.subtopic:
                stmt = stmt.where(
                    Question.subtopic_id == await resolve_subtopic_id(db, f.subtopic)
                )
            if f.difficulty is not None:
                stmt = stmt.where(Question.difficulty == f.difficulty)
            if f.question_format:
                stmt = stmt.where(Question.question_format == f.question_format)
            if f.question_type:
                stmt = stmt.where(Question.question_type == f.question_type)
            if f.answer_type is not None:
                stmt = stmt.where(Question.answer_type == f.answer_type)
            stmt = stmt.order_by(*content_service.exam_chronological_order(), Question.order)
            qids = list((await db.execute(stmt)).scalars().all())
            if body.shuffle:
                random.shuffle(qids)
            qids = qids[: (body.limit or 20)]
        else:
            raise AppError(
                400,
                "custom_criteria_required",
                "Provide either 'questionIds' or 'filters' for custom attempts.",
            )
        default_title = "Custom Practice"
        default_subtitle = f"{len(qids)} questions"
        default_duration_sec = None

    else:  # AttemptKind.mistake_retry
        if body.source_attempt_id is not None:
            src = (
                await db.execute(
                    select(Attempt).where(
                        Attempt.id == body.source_attempt_id, Attempt.user_id == user.id
                    )
                )
            ).scalar_one_or_none()
            if src is None:
                raise AppError(404, "attempt_not_found", "Source attempt was not found.")
            if src.status != AttemptStatus.submitted:
                raise AppError(
                    409,
                    "attempt_not_submitted",
                    "Source attempt must be submitted before retrying mistakes.",
                )
            source_attempt_id = src.id
            if body.resume:
                existing = (
                    await db.execute(
                        select(Attempt)
                        .where(
                            Attempt.user_id == user.id,
                            Attempt.kind == AttemptKind.mistake_retry,
                            Attempt.source_attempt_id == src.id,
                            Attempt.status == AttemptStatus.in_progress,
                        )
                        .order_by(Attempt.started_at.desc())
                        .limit(1)
                    )
                ).scalar_one_or_none()
                if existing is not None and not _is_expired(existing, datetime.now(UTC)):
                    return await _build_active_attempt(db, existing)
            # Mistakes = every scored question not answered correctly: wrong *and* skipped.
            src_qids = _question_uuids(src)
            correct_set = set(
                (
                    await db.execute(
                        select(AttemptAnswer.question_id).where(
                            AttemptAnswer.attempt_id == src.id,
                            AttemptAnswer.is_correct.is_(True),
                        )
                    )
                )
                .scalars()
                .all()
            )
            scorable_set = set(
                (
                    await db.execute(
                        select(Question.id).where(
                            Question.id.in_(src_qids),
                            Question.status != QuestionStatus.question_error,
                            Question.answer_type != AnswerType.open_ended,
                        )
                    )
                )
                .scalars()
                .all()
            )
            wrong_set = scorable_set - correct_set
            # Preserve original question order
            ordered_wrong = [qid for qid in src_qids if qid in wrong_set]
            # Filter to still-published & accessible questions
            if ordered_wrong:
                acc_stmt = _accessible_published_questions_stmt(user).where(
                    Question.id.in_(ordered_wrong)
                )
                acc_set = set((await db.execute(acc_stmt)).scalars().all())
                qids = [qid for qid in ordered_wrong if qid in acc_set]
            default_title = f"Mistake Retry: {src.title}"[:200]
            default_subtitle = "Wrong and skipped questions from previous attempt"
            default_scheme = dict(src.marking_scheme)
        else:
            wrong_stmt = (
                select(AttemptAnswer.question_id, func.max(Attempt.submitted_at).label("last_at"))
                .join(Attempt, AttemptAnswer.attempt_id == Attempt.id)
                .join(Question, AttemptAnswer.question_id == Question.id)
                .join(Exam, Question.exam_id == Exam.id)
                .where(
                    Attempt.user_id == user.id,
                    Attempt.status == AttemptStatus.submitted,
                    AttemptAnswer.is_correct.is_(False),
                    Exam.is_published.is_(True),
                )
                .group_by(AttemptAnswer.question_id)
                .order_by(func.max(Attempt.submitted_at).desc())
                .limit(body.limit or 25)
            )
            if user.plan != Plan.premium:
                wrong_stmt = wrong_stmt.where(Exam.access == AccessTier.free)
            qids = [qid for qid, _ in (await db.execute(wrong_stmt)).all()]
            default_title = "Mistake Retry"
            default_subtitle = "Recent wrong answers"

        if body.shuffle:
            random.shuffle(qids)
        if body.limit is not None:
            qids = qids[: body.limit]
        if not qids:
            raise AppError(
                400, "no_mistakes_found", "No wrong answers were found to retry."
            )
        default_duration_sec = max(60, len(qids) * 60)

    if not qids:
        raise AppError(
            400, "no_questions_available", "No matching questions were found for this attempt."
        )

    duration_sec = body.duration_sec if body.duration_sec is not None else default_duration_sec
    scheme_dict = (
        body.marking_scheme.model_dump() if body.marking_scheme is not None else default_scheme
    )
    now = datetime.now(UTC)
    expires_at = now + timedelta(seconds=duration_sec) if duration_sec else None

    attempt = Attempt(
        user_id=user.id,
        kind=body.kind,
        status=AttemptStatus.in_progress,
        title=body.title or default_title,
        subtitle=body.subtitle if body.subtitle is not None else default_subtitle,
        exam_id=exam_id,
        section_id=section_id,
        topic_id=topic_id,
        subtopic_id=subtopic_id,
        source_attempt_id=source_attempt_id,
        question_ids=[str(qid) for qid in qids],
        marking_scheme=scheme_dict,
        duration_sec=duration_sec,
        current_index=0,
        started_at=now,
        expires_at=expires_at,
        created_at=now,
        updated_at=now,
    )
    db.add(attempt)
    await db.commit()
    await db.refresh(attempt)
    return await _build_active_attempt(db, attempt)


async def list_attempts(
    db: AsyncSession,
    user: User,
    *,
    status: AttemptStatus | None = None,
    kind: AttemptKind | None = None,
    exam_ref: str | None = None,
    limit: int = 20,
    offset: int = 0,
) -> PaginatedResponse[AttemptSummaryOut]:
    await finalize_expired_attempts(db, user.id)
    base_stmt = select(Attempt).where(Attempt.user_id == user.id)
    if status is not None:
        base_stmt = base_stmt.where(Attempt.status == status)
    if kind is not None:
        base_stmt = base_stmt.where(Attempt.kind == kind)
    if exam_ref:
        exam = await content_service._resolve_exam(db, exam_ref)
        base_stmt = base_stmt.where(Attempt.exam_id == exam.id)

    total = int(
        (await db.execute(select(func.count()).select_from(base_stmt.subquery()))).scalar_one()
    )
    rows = list(
        (
            await db.execute(
                base_stmt.order_by(Attempt.started_at.desc()).limit(limit).offset(offset)
            )
        )
        .scalars()
        .all()
    )
    return PaginatedResponse(
        items=[serialize_attempt_summary(a) for a in rows],
        total=total,
        limit=limit,
        offset=offset,
        has_more=(offset + len(rows)) < total,
    )


async def exam_attempt_summaries(
    db: AsyncSession, user: User, exam_ref: str | None = None
) -> list[ExamAttemptSummaryOut]:
    """Best score, attempt count, active attempt and recent results per paper, in one call."""
    await finalize_expired_attempts(db, user.id)
    stmt = select(Attempt).where(
        Attempt.user_id == user.id,
        Attempt.kind == AttemptKind.exam,
        Attempt.exam_id.is_not(None),
        Attempt.status.in_([AttemptStatus.submitted, AttemptStatus.in_progress]),
    )
    if exam_ref:
        exam = await content_service._resolve_exam(db, exam_ref)
        stmt = stmt.where(Attempt.exam_id == exam.id)
    rows = list((await db.execute(stmt.order_by(Attempt.started_at.desc()))).scalars().all())

    by_exam: dict[uuid.UUID, list[Attempt]] = defaultdict(list)
    for a in rows:
        by_exam[a.exam_id].append(a)

    out: list[ExamAttemptSummaryOut] = []
    for exam_id, attempts in by_exam.items():
        submitted = [a for a in attempts if a.status == AttemptStatus.submitted]
        active = next((a for a in attempts if a.status == AttemptStatus.in_progress), None)
        best = max(
            submitted,
            key=lambda a: (a.score_total if a.score_total is not None else float("-inf")),
            default=None,
        )
        out.append(
            ExamAttemptSummaryOut(
                exam_id=exam_id,
                submitted_count=len(submitted),
                best=serialize_attempt_summary(best) if best else None,
                active=serialize_attempt_summary(active) if active else None,
                recent=[serialize_attempt_summary(a) for a in submitted[:5]],
            )
        )
    return out


async def get_attempt(
    db: AsyncSession, user: User, attempt_id: uuid.UUID
) -> AttemptActiveOut:
    attempt = (
        await db.execute(
            select(Attempt).where(Attempt.id == attempt_id, Attempt.user_id == user.id)
        )
    ).scalar_one_or_none()
    if attempt is None:
        raise AppError(404, "attempt_not_found", "Attempt was not found.")
    if attempt.status == AttemptStatus.in_progress and _is_expired(attempt, datetime.now(UTC)):
        await finalize_expired_attempts(db, user.id)
        await db.refresh(attempt)
    return await _build_active_attempt(db, attempt)


async def _upsert_answers(
    db: AsyncSession,
    attempt: Attempt,
    answers: list[AttemptAnswerUpsertIn],
    now: datetime,
) -> int:
    if not answers:
        return 0
    allowed_qids = set(_question_uuids(attempt))
    for item in answers:
        if item.question_id not in allowed_qids:
            raise AppError(
                400,
                "invalid_question_id",
                f"Question '{item.question_id}' does not belong to this attempt.",
            )

    for item in answers:
        sent = item.model_fields_set
        values: dict = {
            "attempt_id": attempt.id,
            "question_id": item.question_id,
            "selected_options": list(item.selected_options or []),
            "answer_text": item.answer_text,
            "is_flagged": bool(item.is_flagged) if item.is_flagged is not None else False,
            "time_spent_sec": item.time_spent_sec if item.time_spent_sec is not None else 0,
            "updated_at": now,
        }
        update_set: dict = {"updated_at": now}
        if "selected_options" in sent:
            update_set["selected_options"] = list(item.selected_options or [])
        if "answer_text" in sent:
            update_set["answer_text"] = item.answer_text
        if "is_flagged" in sent and item.is_flagged is not None:
            update_set["is_flagged"] = item.is_flagged
        if "time_spent_sec" in sent and item.time_spent_sec is not None:
            update_set["time_spent_sec"] = item.time_spent_sec

        stmt = (
            pg_insert(AttemptAnswer)
            .values(**values)
            .on_conflict_do_update(
                index_elements=[AttemptAnswer.attempt_id, AttemptAnswer.question_id],
                set_=update_set,
            )
        )
        await db.execute(stmt)
    return len(answers)


async def save_attempt_answers(
    db: AsyncSession,
    user: User,
    attempt_id: uuid.UUID,
    body: SaveAttemptAnswersRequest,
) -> SaveAttemptAnswersOut:
    attempt = (
        await db.execute(
            select(Attempt)
            .where(Attempt.id == attempt_id, Attempt.user_id == user.id)
            .with_for_update()
        )
    ).scalar_one_or_none()
    if attempt is None:
        raise AppError(404, "attempt_not_found", "Attempt was not found.")
    if attempt.status != AttemptStatus.in_progress:
        raise AppError(
            409,
            "attempt_not_in_progress",
            "Answers can only be saved while the attempt is in progress.",
        )

    now = datetime.now(UTC)
    if _is_expired(attempt, now):
        await _finalize_attempt(db, attempt, now)
        raise AppError(
            409, "attempt_expired", "Time is up. The attempt was submitted with your saved answers."
        )
    if body.current_index is not None:
        q_count = len(attempt.question_ids or [])
        if q_count > 0 and body.current_index >= q_count:
            raise AppError(
                400,
                "invalid_current_index",
                f"currentIndex must be between 0 and {q_count - 1}.",
            )
        attempt.current_index = body.current_index

    saved_count = await _upsert_answers(db, attempt, body.answers, now)
    attempt.updated_at = now
    await db.commit()
    return SaveAttemptAnswersOut(
        attempt_id=attempt.id,
        saved_count=saved_count,
        current_index=attempt.current_index,
        updated_at=now,
    )


async def submit_attempt(
    db: AsyncSession,
    user: User,
    attempt_id: uuid.UUID,
    body: SubmitAttemptRequest | None = None,
) -> AttemptReviewOut:
    attempt = (
        await db.execute(
            select(Attempt)
            .where(Attempt.id == attempt_id, Attempt.user_id == user.id)
            .with_for_update()
        )
    ).scalar_one_or_none()
    if attempt is None:
        raise AppError(404, "attempt_not_found", "Attempt was not found.")
    if attempt.status == AttemptStatus.abandoned:
        raise AppError(409, "attempt_abandoned", "Cannot submit an abandoned attempt.")
    if attempt.status == AttemptStatus.submitted:
        # Idempotent submit: return existing review without mutating timestamps or scores.
        return await _build_attempt_review(db, attempt)

    now = datetime.now(UTC)
    # Answers sent with a late submit are ignored; what was saved before time ran out is graded.
    if body is not None and body.answers and not _is_expired(attempt, now):
        await _upsert_answers(db, attempt, body.answers, now)
    await _finalize_attempt(db, attempt, now)
    await db.refresh(attempt)
    return await _build_attempt_review(db, attempt)


# Time allowed after expires_at for in-flight saves and the client's automatic submit to land.
SUBMIT_GRACE = timedelta(seconds=30)


def _is_expired(attempt: Attempt, now: datetime) -> bool:
    return attempt.expires_at is not None and now > attempt.expires_at + SUBMIT_GRACE


async def finalize_expired_attempts(db: AsyncSession, user_id: uuid.UUID) -> int:
    """Submit (grade) this user's in-progress attempts whose time ran out.

    The timer is enforced on the server: an attempt left open past its deadline (closed tab,
    "save & exit", failed automatic submit) is graded on what was saved, instead of staying
    resumable forever.
    """
    now = datetime.now(UTC)
    expired = list(
        (
            await db.execute(
                select(Attempt)
                .where(
                    Attempt.user_id == user_id,
                    Attempt.status == AttemptStatus.in_progress,
                    Attempt.expires_at.is_not(None),
                    Attempt.expires_at < now - SUBMIT_GRACE,
                )
                .with_for_update(skip_locked=True)
            )
        )
        .scalars()
        .all()
    )
    for attempt in expired:
        await _finalize_attempt(db, attempt, now)
    return len(expired)


async def _finalize_attempt(db: AsyncSession, attempt: Attempt, now: datetime) -> None:
    """Grade every saved answer, mark the attempt submitted and commit."""
    qids = _question_uuids(attempt)
    questions = await _load_ordered_questions(db, qids)
    sol_by_qid, subj_by_id, sec_by_id, topic_by_id = await _load_scoring_context(db, questions)

    ans_rows = (
        (await db.execute(select(AttemptAnswer).where(AttemptAnswer.attempt_id == attempt.id)))
        .scalars()
        .all()
    )
    ans_by_qid = {a.question_id: a for a in ans_rows}

    scheme = scoring.MarkingScheme.from_dict(attempt.marking_scheme)
    q_inputs = [
        scoring.QuestionToScore(
            question_id=q.id,
            status=q.status,
            answer_type=q.answer_type,
            marks=q.marks,
            correct_options=list(sol_by_qid[q.id].correct_options) if q.id in sol_by_qid else [],
            answer_text=sol_by_qid[q.id].answer_text if q.id in sol_by_qid else None,
            subject_id=q.subject_id,
            subject_slug=subj_by_id[q.subject_id].slug if q.subject_id in subj_by_id else None,
            subject_name=subj_by_id[q.subject_id].name if q.subject_id in subj_by_id else None,
            section_id=q.section_id,
            section_label=(
                sec_by_id[q.section_id].label or f"Section {sec_by_id[q.section_id].section_no}"
                if q.section_id in sec_by_id
                else None
            ),
            topic_id=q.topic_id,
            topic_slug=topic_by_id[q.topic_id].slug if q.topic_id in topic_by_id else None,
            topic_name=topic_by_id[q.topic_id].name if q.topic_id in topic_by_id else None,
        )
        for q in questions
    ]
    user_answers = {
        qid: scoring.UserAnswer(
            selected_options=list(a.selected_options or []),
            answer_text=a.answer_text,
        )
        for qid, a in ans_by_qid.items()
    }
    grade = scoring.score_attempt(q_inputs, user_answers, scheme)

    # Persist graded results on every saved AttemptAnswer row.
    for qid, ans in ans_by_qid.items():
        qgrade = grade.grades.get(qid)
        if qgrade is not None:
            ans.is_correct = qgrade.is_correct
            ans.marks_awarded = qgrade.marks_awarded

    elapsed = max(0, int((now - attempt.started_at).total_seconds()))
    time_used_sec = min(elapsed, attempt.duration_sec) if attempt.duration_sec else elapsed
    if attempt.expires_at is not None and now > attempt.expires_at:
        # Finalized late (lazily): record the deadline, not the moment we noticed.
        now = attempt.expires_at

    attempt.status = AttemptStatus.submitted
    attempt.submitted_at = now
    attempt.time_used_sec = time_used_sec
    attempt.score_total = grade.score_total
    attempt.score_max = grade.score_max
    attempt.correct_count = grade.correct_count
    attempt.wrong_count = grade.wrong_count
    attempt.blank_count = grade.blank_count
    attempt.unscored_count = grade.unscored_count
    attempt.updated_at = now

    await db.commit()


async def get_attempt_review(
    db: AsyncSession, user: User, attempt_id: uuid.UUID
) -> AttemptReviewOut:
    attempt = (
        await db.execute(
            select(Attempt).where(Attempt.id == attempt_id, Attempt.user_id == user.id)
        )
    ).scalar_one_or_none()
    if attempt is None:
        raise AppError(404, "attempt_not_found", "Attempt was not found.")
    if attempt.status != AttemptStatus.submitted:
        raise AppError(
            409,
            "attempt_not_submitted",
            "Review is only available after the attempt has been submitted.",
        )
    return await _build_attempt_review(db, attempt)


async def abandon_attempt(
    db: AsyncSession, user: User, attempt_id: uuid.UUID
) -> AttemptSummaryOut:
    attempt = (
        await db.execute(
            select(Attempt)
            .where(Attempt.id == attempt_id, Attempt.user_id == user.id)
            .with_for_update()
        )
    ).scalar_one_or_none()
    if attempt is None:
        raise AppError(404, "attempt_not_found", "Attempt was not found.")
    if attempt.status == AttemptStatus.submitted:
        raise AppError(
            409, "attempt_already_submitted", "Cannot abandon an already submitted attempt."
        )
    if attempt.status == AttemptStatus.abandoned:
        return serialize_attempt_summary(attempt)

    attempt.status = AttemptStatus.abandoned
    attempt.updated_at = datetime.now(UTC)
    await db.commit()
    await db.refresh(attempt)
    return serialize_attempt_summary(attempt)
