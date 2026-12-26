"""Content read services: exams, sections, groups, questions, solutions, key terms."""

from __future__ import annotations

import uuid
from collections import defaultdict

from sqlalchemy import Select, case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.ids import parse_uuid
from app.models.content import (
    AccessTier,
    AnswerType,
    Difficulty,
    Exam,
    KeyTerm,
    KeyTermQuestion,
    Question,
    QuestionGroup,
    QuestionStatus,
    QuestionTag,
    Section,
    Solution,
    TagRole,
)
from app.models.taxonomy import Subject, Topic
from app.models.user import Plan, Program, User
from app.schemas.common import PaginatedResponse
from app.schemas.content import (
    ExamAnalyticsOut,
    ExamDetailOut,
    ExamQuestionStatOut,
    ExamSummaryOut,
    GroupOut,
    GroupSolutionOut,
    KeyTermDetailOut,
    KeyTermSummaryOut,
    MarkingSchemeOut,
    QuestionDetailOut,
    QuestionExamMetaOut,
    QuestionImageOut,
    QuestionOptionOut,
    QuestionOut,
    QuestionSolutionResponse,
    SectionDetailOut,
    SectionSummaryOut,
    SolutionFigureOut,
    SolutionOut,
    TableDataOut,
)
from app.services.taxonomy import (
    resolve_module_id,
    resolve_subject_id,
    resolve_subtopic_id,
    resolve_topic,
)


def resolve_media_url(path: str | None) -> str | None:
    """Resolve a canonical relative media path (e.g. `media/bba-2005-2006/q.svg`) into a URL."""
    if not path:
        return None
    if path.startswith(("http://", "https://", "/")):
        return path
    base = get_settings().media_base_url.rstrip("/")
    if not base:
        return path
    trimmed = path.removeprefix("media/").lstrip("/")
    return f"{base}/{trimmed}"


def _serialize_table(raw: dict | None) -> TableDataOut | None:
    if raw is None:
        return None
    return TableDataOut(rows=raw.get("rows", []), header=raw.get("header"))


def _serialize_question(q: Question) -> QuestionOut:
    return QuestionOut(
        id=q.id,
        slug=q.slug,
        exam_id=q.exam_id,
        section_id=q.section_id,
        group_id=q.group_id,
        order=q.order,
        number=q.number,
        label=q.label,
        question_type=q.question_type,
        question_format=q.question_format,
        stem=q.stem,
        options=[
            QuestionOptionOut(label=opt["label"], text=opt.get("text")) for opt in (q.options or [])
        ],
        table=_serialize_table(q.table_data),
        images=[
            QuestionImageOut(
                id=img.get("id"),
                role=img.get("role"),
                placement=img.get("placement"),
                caption=img.get("caption"),
                src=resolve_media_url(img["src"]) or img["src"],
                svg=resolve_media_url(img.get("svg")),
            )
            for img in (q.images or [])
        ],
        marks=q.marks,
        marks_display=q.marks_display,
        status=q.status,
        difficulty=q.difficulty,
        answer_type=q.answer_type,
        subject_id=q.subject_id,
        module_id=q.module_id,
        topic_id=q.topic_id,
        subtopic_id=q.subtopic_id,
    )


def _serialize_group(g: QuestionGroup, question_ids: list[uuid.UUID]) -> GroupOut:
    """Serialize a QuestionGroup without `solution` (exam-safe)."""
    return GroupOut(
        id=g.id,
        slug=g.slug,
        exam_id=g.exam_id,
        section_id=g.section_id,
        order=g.order,
        label=g.label,
        marks_display=g.marks_display,
        instruction=g.instruction,
        passage=g.passage,
        table=_serialize_table(g.table_data),
        word_box=list(g.word_box) if g.word_box is not None else None,
        image=resolve_media_url(g.image),
        layout=list(g.layout or []),
        question_ids=question_ids,
    )


def serialize_group_solution(group: QuestionGroup | None) -> GroupSolutionOut | None:
    if group is None or not group.solution:
        return None
    return GroupSolutionOut(bn_mix=group.solution["bn_mix"], en=group.solution["en"])


def serialize_solution(sol: Solution, question_slug: str) -> SolutionOut:
    return SolutionOut(
        id=sol.id,
        question_id=sol.question_id,
        question_slug=question_slug,
        answer_type=sol.answer_type,
        correct_options=list(sol.correct_options or []),
        answer_text=sol.answer_text,
        bn_mix=sol.bn_mix,
        en=sol.en,
        shortcut_bn_mix=sol.shortcut_bn_mix,
        shortcut_en=sol.shortcut_en,
        figures=[
            SolutionFigureOut(
                src=resolve_media_url(fig["src"]) or fig["src"],
                svg=resolve_media_url(fig.get("svg")),
            )
            for fig in (sol.figures or [])
        ],
    )


def exam_chronological_order() -> tuple:
    """ORDER BY clauses for newest paper first.

    Ordering by slug put June above December of the same year (`mba-2017-june` > `mba-2017-dec`).
    Rank the sitting by the month in the session text instead ("December 2017", "Dec 2024",
    "May 2018"; BBA sessions like "2005-2006" have no month, rank equally and fall back to slug).
    """
    session = func.lower(Exam.session)
    month_rank = case(
        (session.like("%dec%"), 12),
        (session.like("%nov%"), 11),
        (session.like("%oct%"), 10),
        (session.like("%sep%"), 9),
        (session.like("%aug%"), 8),
        (session.like("%jul%"), 7),
        (session.like("%jun%"), 6),
        (session.like("%may%"), 5),
        (session.like("%apr%"), 4),
        (session.like("%mar%"), 3),
        (session.like("%feb%"), 2),
        (session.like("%jan%"), 1),
        else_=0,
    )
    return (Exam.year.desc().nullslast(), month_rank.desc(), Exam.slug.desc())


def _check_exam_access(exam: Exam, user: User | None) -> None:
    if exam.access == AccessTier.premium and (user is None or user.plan != Plan.premium):
        raise AppError(
            403,
            "premium_required",
            "This paper requires a Premium plan.",
        )


async def _resolve_exam(db: AsyncSession, ref: str) -> Exam:
    uid = parse_uuid(ref)
    stmt = select(Exam).where(
        Exam.is_published.is_(True), Exam.id == uid if uid else Exam.slug == ref
    )
    exam = (await db.execute(stmt)).scalar_one_or_none()
    if exam is None:
        raise AppError(404, "exam_not_found", f"Exam '{ref}' was not found.")
    return exam


async def resolve_section(db: AsyncSession, ref: str) -> Section:
    uid = parse_uuid(ref)
    stmt = (
        select(Section)
        .join(Exam, Section.exam_id == Exam.id)
        .where(Exam.is_published.is_(True), Section.id == uid if uid else Section.slug == ref)
    )
    section = (await db.execute(stmt)).scalar_one_or_none()
    if section is None:
        raise AppError(404, "section_not_found", f"Section '{ref}' was not found.")
    return section


async def _resolve_section_id(db: AsyncSession, ref: str) -> uuid.UUID:
    uid = parse_uuid(ref)
    stmt = select(Section.id).where(Section.id == uid if uid else Section.slug == ref)
    found = (await db.execute(stmt)).scalar_one_or_none()
    if found is None:
        raise AppError(404, "section_not_found", f"Section '{ref}' was not found.")
    return found


async def _resolve_question(db: AsyncSession, ref: str) -> Question:
    uid = parse_uuid(ref)
    stmt = (
        select(Question)
        .join(Exam, Question.exam_id == Exam.id)
        .where(Exam.is_published.is_(True), Question.id == uid if uid else Question.slug == ref)
    )
    question = (await db.execute(stmt)).scalar_one_or_none()
    if question is None:
        raise AppError(404, "question_not_found", f"Question '{ref}' was not found.")
    return question


async def list_exams(
    db: AsyncSession,
    *,
    program: Program | None = None,
    year: int | None = None,
    q: str | None = None,
) -> list[ExamSummaryOut]:
    stmt = (
        select(Exam)
        .where(Exam.is_published.is_(True))
        .order_by(*exam_chronological_order())
    )
    if program is not None:
        stmt = stmt.where(Exam.program == program)
    if year is not None:
        stmt = stmt.where(Exam.year == year)
    if q and q.strip():
        pat = f"%{q.strip()}%"
        stmt = stmt.where(Exam.title.ilike(pat) | Exam.session.ilike(pat) | Exam.slug.ilike(pat))

    exams = list((await db.execute(stmt)).scalars().all())
    if not exams:
        return []

    exam_ids = [e.id for e in exams]
    sec_stmt = (
        select(Section, Subject.slug)
        .join(Subject, Section.subject_id == Subject.id)
        .where(Section.exam_id.in_(exam_ids))
        .order_by(Section.exam_id, Section.order)
    )
    sections_by_exam: dict[uuid.UUID, list[SectionSummaryOut]] = defaultdict(list)
    for sec, subj_slug in (await db.execute(sec_stmt)).all():
        sections_by_exam[sec.exam_id].append(
            SectionSummaryOut(
                id=sec.id,
                slug=sec.slug,
                part_no=sec.part_no,
                part_label=sec.part_label,
                section_no=sec.section_no,
                label=sec.label,
                marks_display=sec.marks_display,
                subject_id=sec.subject_id,
                subject_slug=subj_slug,
                order=sec.order,
                question_count=sec.question_count,
            )
        )

    return [
        ExamSummaryOut(
            id=e.id,
            slug=e.slug,
            code=e.code,
            program=e.program,
            program_name=e.program_name,
            institute=e.institute,
            session=e.session,
            year=e.year,
            title=e.title,
            time_allowed=e.time_allowed,
            total_marks=e.total_marks,
            question_count=e.question_count,
            access=e.access,
            duration_min=e.duration_min,
            marking_scheme=MarkingSchemeOut.model_validate(e.marking_scheme),
            sections=sections_by_exam.get(e.id, []),
        )
        for e in exams
    ]


async def get_exam_detail(
    db: AsyncSession, exam_ref: str, user: User | None
) -> ExamDetailOut:
    exam = await _resolve_exam(db, exam_ref)
    _check_exam_access(exam, user)

    sec_rows = (
        await db.execute(
            select(Section, Subject.slug)
            .join(Subject, Section.subject_id == Subject.id)
            .where(Section.exam_id == exam.id)
            .order_by(Section.order)
        )
    ).all()

    groups = list(
        (
            await db.execute(
                select(QuestionGroup)
                .where(QuestionGroup.exam_id == exam.id)
                .order_by(QuestionGroup.section_id, QuestionGroup.order)
            )
        )
        .scalars()
        .all()
    )

    # Deliberately never joins Solution
    questions = list(
        (
            await db.execute(
                select(Question)
                .where(Question.exam_id == exam.id)
                .order_by(Question.order)
            )
        )
        .scalars()
        .all()
    )

    qids_by_group: dict[uuid.UUID, list[uuid.UUID]] = defaultdict(list)
    for q in questions:
        qids_by_group[q.group_id].append(q.id)

    gids_by_section: dict[uuid.UUID, list[uuid.UUID]] = defaultdict(list)
    sec_order = {sec.id: sec.order for sec, _ in sec_rows}
    ordered_groups = sorted(groups, key=lambda g: (sec_order.get(g.section_id, 0), g.order))
    for g in ordered_groups:
        gids_by_section[g.section_id].append(g.id)

    section_summaries: list[SectionSummaryOut] = []
    section_details: list[SectionDetailOut] = []
    for sec, subj_slug in sec_rows:
        base = {
            "id": sec.id,
            "slug": sec.slug,
            "part_no": sec.part_no,
            "part_label": sec.part_label,
            "section_no": sec.section_no,
            "label": sec.label,
            "marks_display": sec.marks_display,
            "subject_id": sec.subject_id,
            "subject_slug": subj_slug,
            "order": sec.order,
            "question_count": sec.question_count,
        }
        section_summaries.append(SectionSummaryOut(**base))
        section_details.append(
            SectionDetailOut(
                **base,
                part_marks_display=sec.part_marks_display,
                part_instruction=sec.part_instruction,
                group_ids=gids_by_section.get(sec.id, []),
            )
        )

    return ExamDetailOut(
        id=exam.id,
        slug=exam.slug,
        code=exam.code,
        program=exam.program,
        program_name=exam.program_name,
        institute=exam.institute,
        session=exam.session,
        year=exam.year,
        title=exam.title,
        time_allowed=exam.time_allowed,
        total_marks=exam.total_marks,
        question_count=exam.question_count,
        access=exam.access,
        duration_min=exam.duration_min,
        marking_scheme=MarkingSchemeOut.model_validate(exam.marking_scheme),
        sections=section_summaries,
        general_instructions=exam.general_instructions,
        sections_detail=section_details,
        groups=[_serialize_group(g, qids_by_group.get(g.id, [])) for g in ordered_groups],
        questions=[_serialize_question(q) for q in questions],
    )


async def get_exam_analytics(db: AsyncSession, exam_ref: str) -> ExamAnalyticsOut:
    """Public, content-safe exam metadata and question taxonomy/difficulty stats.

    Never returns question stems, options, passages, tables, images, or solutions,
    so all users can inspect paper analytics before starting timed tests or practice.
    """
    exam = await _resolve_exam(db, exam_ref)

    sec_rows = (
        await db.execute(
            select(Section, Subject.slug)
            .join(Subject, Section.subject_id == Subject.id)
            .where(Section.exam_id == exam.id)
            .order_by(Section.order)
        )
    ).all()

    stat_rows = (
        await db.execute(
            select(
                Question.section_id,
                Question.difficulty,
                Question.question_type,
                Question.answer_type,
                Question.status,
                Question.topic_id,
                Question.subtopic_id,
            )
            .where(Question.exam_id == exam.id)
            .order_by(Question.order)
        )
    ).all()

    section_summaries: list[SectionSummaryOut] = []
    section_details: list[SectionDetailOut] = []
    for sec, subj_slug in sec_rows:
        base = {
            "id": sec.id,
            "slug": sec.slug,
            "part_no": sec.part_no,
            "part_label": sec.part_label,
            "section_no": sec.section_no,
            "label": sec.label,
            "marks_display": sec.marks_display,
            "subject_id": sec.subject_id,
            "subject_slug": subj_slug,
            "order": sec.order,
            "question_count": sec.question_count,
        }
        section_summaries.append(SectionSummaryOut(**base))
        section_details.append(
            SectionDetailOut(
                **base,
                part_marks_display=sec.part_marks_display,
                part_instruction=sec.part_instruction,
                group_ids=[],
            )
        )

    return ExamAnalyticsOut(
        id=exam.id,
        slug=exam.slug,
        code=exam.code,
        program=exam.program,
        program_name=exam.program_name,
        institute=exam.institute,
        session=exam.session,
        year=exam.year,
        title=exam.title,
        time_allowed=exam.time_allowed,
        total_marks=exam.total_marks,
        question_count=exam.question_count,
        access=exam.access,
        duration_min=exam.duration_min,
        marking_scheme=MarkingSchemeOut.model_validate(exam.marking_scheme),
        sections=section_summaries,
        general_instructions=exam.general_instructions,
        sections_detail=section_details,
        question_stats=[
            ExamQuestionStatOut(
                section_id=row.section_id,
                difficulty=row.difficulty,
                question_type=row.question_type,
                answer_type=row.answer_type,
                status=row.status,
                topic_id=row.topic_id,
                subtopic_id=row.subtopic_id,
            )
            for row in stat_rows
        ],
    )


async def search_questions(
    db: AsyncSession,
    *,
    program: Program | None = None,
    exam_ref: str | None = None,
    section_ref: str | None = None,
    subject_ref: str | None = None,
    module_ref: str | None = None,
    topic_ref: str | None = None,
    include_secondary: bool = True,
    subtopic_ref: str | None = None,
    difficulty: Difficulty | None = None,
    question_format: str | None = None,
    question_type: str | None = None,
    answer_type: AnswerType | None = None,
    status: QuestionStatus | None = None,
    has_image: bool | None = None,
    key_term: str | None = None,
    q: str | None = None,
    limit: int = 20,
    offset: int = 0,
) -> PaginatedResponse[QuestionOut]:
    base_stmt: Select[tuple[Question]] = (
        select(Question)
        .join(Exam, Question.exam_id == Exam.id)
        .where(Exam.is_published.is_(True))
    )

    if program is not None:
        base_stmt = base_stmt.where(Exam.program == program)
    if exam_ref:
        exam = await _resolve_exam(db, exam_ref)
        base_stmt = base_stmt.where(Question.exam_id == exam.id)
    if section_ref:
        sec_id = await _resolve_section_id(db, section_ref)
        base_stmt = base_stmt.where(Question.section_id == sec_id)
    if subject_ref:
        sid = await resolve_subject_id(db, subject_ref)
        base_stmt = base_stmt.where(Question.subject_id == sid)
    if module_ref:
        mid = await resolve_module_id(db, module_ref)
        base_stmt = base_stmt.where(Question.module_id == mid)
    if topic_ref:
        topic = await resolve_topic(db, topic_ref)
        if include_secondary:
            tag_subq = select(QuestionTag.question_id).where(QuestionTag.topic_id == topic.id)
            base_stmt = base_stmt.where(Question.id.in_(tag_subq))
        else:
            base_stmt = base_stmt.where(Question.topic_id == topic.id)
    if subtopic_ref:
        stid = await resolve_subtopic_id(db, subtopic_ref)
        base_stmt = base_stmt.where(Question.subtopic_id == stid)
    if difficulty is not None:
        base_stmt = base_stmt.where(Question.difficulty == difficulty)
    if question_format:
        base_stmt = base_stmt.where(Question.question_format == question_format)
    if question_type:
        base_stmt = base_stmt.where(Question.question_type == question_type)
    if answer_type is not None:
        base_stmt = base_stmt.where(Question.answer_type == answer_type)
    if status is not None:
        base_stmt = base_stmt.where(Question.status == status)
    if has_image is True:
        base_stmt = base_stmt.where(func.jsonb_array_length(Question.images) > 0)
    elif has_image is False:
        base_stmt = base_stmt.where(func.jsonb_array_length(Question.images) == 0)
    if key_term and key_term.strip():
        kt_subq = (
            select(KeyTermQuestion.question_id)
            .join(KeyTerm, KeyTermQuestion.key_term_id == KeyTerm.id)
            .where(KeyTerm.normalized_term == key_term.strip().lower())
        )
        base_stmt = base_stmt.where(Question.id.in_(kt_subq))
    if q and q.strip():
        tsq = func.websearch_to_tsquery("english", q.strip())
        base_stmt = base_stmt.where(Question.search_vector.op("@@")(tsq))

    count_stmt = select(func.count()).select_from(base_stmt.subquery())
    total = int((await db.execute(count_stmt)).scalar_one())

    rows_stmt = (
        base_stmt.order_by(*exam_chronological_order(), Question.order)
        .limit(limit)
        .offset(offset)
    )
    questions = list((await db.execute(rows_stmt)).scalars().all())
    return PaginatedResponse(
        items=[_serialize_question(item) for item in questions],
        total=total,
        limit=limit,
        offset=offset,
        has_more=(offset + len(questions)) < total,
    )


async def get_question_detail(db: AsyncSession, question_ref: str) -> QuestionDetailOut:
    q = await _resolve_question(db, question_ref)
    exam = await db.get(Exam, q.exam_id)
    section = await db.get(Section, q.section_id)
    group = await db.get(QuestionGroup, q.group_id)
    if exam is None or group is None:
        raise AppError(404, "question_not_found", f"Question '{question_ref}' was not found.")

    group_qids = list(
        (
            await db.execute(
                select(Question.id)
                .where(Question.group_id == group.id)
                .order_by(Question.order)
            )
        )
        .scalars()
        .all()
    )

    sec_tags = (
        await db.execute(
            select(Topic.id, Topic.slug)
            .join(QuestionTag, QuestionTag.topic_id == Topic.id)
            .where(QuestionTag.question_id == q.id, QuestionTag.role == TagRole.secondary)
            .order_by(Topic.slug)
        )
    ).all()

    terms = list(
        (
            await db.execute(
                select(KeyTerm.term)
                .join(KeyTermQuestion, KeyTermQuestion.key_term_id == KeyTerm.id)
                .where(KeyTermQuestion.question_id == q.id)
                .order_by(KeyTerm.term)
            )
        )
        .scalars()
        .all()
    )

    base = _serialize_question(q)
    return QuestionDetailOut(
        **base.model_dump(),
        exam=QuestionExamMetaOut(
            id=exam.id,
            slug=exam.slug,
            title=exam.title,
            program=exam.program,
            year=exam.year,
            session=exam.session,
        ),
        section_label=section.label if section else None,
        group=_serialize_group(group, group_qids),
        secondary_topic_ids=[tid for tid, _ in sec_tags],
        secondary_topic_slugs=[tslug for _, tslug in sec_tags],
        key_terms=terms,
    )


async def get_groups_by_ids(
    db: AsyncSession, group_ids: list[uuid.UUID], user: User | None
) -> list[GroupOut]:
    """Stimulus groups (passages, shared tables) for questions drawn from many papers.

    Groups of premium papers are left out for users without Premium, matching exam detail.
    """
    if not group_ids:
        return []
    rows = (
        await db.execute(
            select(QuestionGroup, Exam.access)
            .join(Exam, QuestionGroup.exam_id == Exam.id)
            .where(QuestionGroup.id.in_(group_ids), Exam.is_published.is_(True))
        )
    ).all()
    allowed = [
        g
        for g, access in rows
        if access != AccessTier.premium or (user is not None and user.plan == Plan.premium)
    ]
    if not allowed:
        return []
    q_rows = (
        await db.execute(
            select(Question.group_id, Question.id)
            .where(Question.group_id.in_([g.id for g in allowed]))
            .order_by(Question.order)
        )
    ).all()
    qids_by_group: dict[uuid.UUID, list[uuid.UUID]] = defaultdict(list)
    for gid, qid in q_rows:
        qids_by_group[gid].append(qid)
    return [_serialize_group(g, qids_by_group[g.id]) for g in allowed]


async def get_question_solution(
    db: AsyncSession, question_ref: str, user: User
) -> QuestionSolutionResponse:
    q = await _resolve_question(db, question_ref)
    exam = await db.get(Exam, q.exam_id)
    if exam is None:
        raise AppError(404, "question_not_found", f"Question '{question_ref}' was not found.")
    _check_exam_access(exam, user)

    sol = (
        await db.execute(select(Solution).where(Solution.question_id == q.id))
    ).scalar_one_or_none()
    if sol is None:
        raise AppError(404, "solution_not_found", "Solution is not available for this question.")

    group = await db.get(QuestionGroup, q.group_id)
    return QuestionSolutionResponse(
        solution=serialize_solution(sol, q.slug),
        group_solution=serialize_group_solution(group),
    )


async def list_key_terms(
    db: AsyncSession,
    *,
    q: str | None = None,
    min_count: int = 1,
    limit: int = 50,
    offset: int = 0,
) -> PaginatedResponse[KeyTermSummaryOut]:
    base_stmt = select(KeyTerm).where(KeyTerm.question_count >= min_count)
    if q and q.strip():
        norm = q.strip().lower()
        base_stmt = base_stmt.where(KeyTerm.normalized_term.like(f"%{norm}%"))

    count_stmt = select(func.count()).select_from(base_stmt.subquery())
    total = int((await db.execute(count_stmt)).scalar_one())
    terms = list(
        (
            await db.execute(
                base_stmt.order_by(KeyTerm.question_count.desc(), KeyTerm.term)
                .limit(limit)
                .offset(offset)
            )
        )
        .scalars()
        .all()
    )
    return PaginatedResponse(
        items=[KeyTermSummaryOut.model_validate(t) for t in terms],
        total=total,
        limit=limit,
        offset=offset,
        has_more=(offset + len(terms)) < total,
    )


async def get_key_term_detail(db: AsyncSession, term_ref: str) -> KeyTermDetailOut:
    uid = parse_uuid(term_ref)
    if uid is not None:
        stmt = select(KeyTerm).where(KeyTerm.id == uid)
    else:
        stmt = select(KeyTerm).where(KeyTerm.normalized_term == term_ref.strip().lower())
    kt = (await db.execute(stmt)).scalar_one_or_none()
    if kt is None:
        raise AppError(404, "key_term_not_found", f"Key term '{term_ref}' was not found.")

    questions = list(
        (
            await db.execute(
                select(Question)
                .join(KeyTermQuestion, KeyTermQuestion.question_id == Question.id)
                .join(Exam, Question.exam_id == Exam.id)
                .where(KeyTermQuestion.key_term_id == kt.id, Exam.is_published.is_(True))
                .order_by(*exam_chronological_order(), Question.order)
            )
        )
        .scalars()
        .all()
    )
    return KeyTermDetailOut(
        id=kt.id,
        term=kt.term,
        normalized_term=kt.normalized_term,
        question_count=kt.question_count,
        questions=[_serialize_question(q) for q in questions],
    )
