"""Taxonomy read services: subjects -> modules -> topics -> subtopics + enums."""

from __future__ import annotations

import uuid
from collections import defaultdict

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.core.ids import parse_uuid
from app.models.content import (
    AnswerType,
    DatasetImport,
    Difficulty,
    Exam,
    Question,
    QuestionStatus,
    QuestionTag,
    TagRole,
)
from app.models.taxonomy import Module, Subject, Subtopic, Topic
from app.models.user import Program
from app.schemas.taxonomy import (
    ModuleNodeOut,
    QuestionFormatEnumOut,
    QuestionTypeEnumOut,
    SubjectNodeOut,
    SubjectSummaryOut,
    SubtopicOut,
    TaxonomyEnumsOut,
    TaxonomyTreeOut,
    TopicDetailOut,
    TopicNodeOut,
    TopicSummaryOut,
)


async def resolve_subject_id(db: AsyncSession, ref: str) -> uuid.UUID:
    uid = parse_uuid(ref)
    stmt = select(Subject.id).where(Subject.id == uid if uid else Subject.slug == ref)
    found = (await db.execute(stmt)).scalar_one_or_none()
    if found is None:
        raise AppError(404, "subject_not_found", f"Subject '{ref}' was not found.")
    return found


async def resolve_module_id(db: AsyncSession, ref: str) -> uuid.UUID:
    uid = parse_uuid(ref)
    stmt = select(Module.id).where(Module.id == uid if uid else Module.slug == ref)
    found = (await db.execute(stmt)).scalar_one_or_none()
    if found is None:
        raise AppError(404, "module_not_found", f"Module '{ref}' was not found.")
    return found


async def resolve_topic(db: AsyncSession, ref: str) -> Topic:
    uid = parse_uuid(ref)
    stmt = select(Topic).where(Topic.id == uid if uid else Topic.slug == ref)
    topic = (await db.execute(stmt)).scalar_one_or_none()
    if topic is None:
        raise AppError(404, "topic_not_found", f"Topic '{ref}' was not found.")
    return topic


async def resolve_subtopic(db: AsyncSession, ref: str) -> Subtopic:
    uid = parse_uuid(ref)
    stmt = select(Subtopic).where(Subtopic.id == uid if uid else Subtopic.slug == ref)
    found = (await db.execute(stmt)).scalar_one_or_none()
    if found is None:
        raise AppError(404, "subtopic_not_found", f"Subtopic '{ref}' was not found.")
    return found


async def resolve_subtopic_id(db: AsyncSession, ref: str) -> uuid.UUID:
    return (await resolve_subtopic(db, ref)).id


async def _program_counts(
    db: AsyncSession, program: Program
) -> tuple[
    dict[uuid.UUID, int],
    dict[uuid.UUID, int],
    dict[uuid.UUID, int],
    dict[uuid.UUID, int],
    dict[uuid.UUID, int],
]:
    """Compute live primary & secondary question counts filtered by `exams.program`."""
    # Primary counts across all 4 levels in one grouped query
    q_stmt = (
        select(
            Question.subject_id,
            Question.module_id,
            Question.topic_id,
            Question.subtopic_id,
            func.count(Question.id),
        )
        .join(Exam, Question.exam_id == Exam.id)
        .where(Exam.program == program, Exam.is_published.is_(True))
        .group_by(
            Question.subject_id,
            Question.module_id,
            Question.topic_id,
            Question.subtopic_id,
        )
    )
    subj_c: dict[uuid.UUID, int] = defaultdict(int)
    mod_c: dict[uuid.UUID, int] = defaultdict(int)
    top_c: dict[uuid.UUID, int] = defaultdict(int)
    sub_c: dict[uuid.UUID, int] = defaultdict(int)

    for sid, mid, tid, stid, cnt in (await db.execute(q_stmt)).all():
        n = int(cnt)
        subj_c[sid] += n
        mod_c[mid] += n
        top_c[tid] += n
        sub_c[stid] += n

    # Secondary topic counts filtered by program
    sec_stmt = (
        select(QuestionTag.topic_id, func.count(QuestionTag.question_id))
        .join(Question, QuestionTag.question_id == Question.id)
        .join(Exam, Question.exam_id == Exam.id)
        .where(
            QuestionTag.role == TagRole.secondary,
            Exam.program == program,
            Exam.is_published.is_(True),
        )
        .group_by(QuestionTag.topic_id)
    )
    sec_c: dict[uuid.UUID, int] = {tid: int(cnt) for tid, cnt in (await db.execute(sec_stmt)).all()}
    return subj_c, mod_c, top_c, sub_c, sec_c


async def _latest_dataset_version(db: AsyncSession) -> str:
    stmt = (
        select(DatasetImport.version)
        .where(DatasetImport.status == "succeeded")
        .order_by(DatasetImport.imported_at.desc())
        .limit(1)
    )
    return (await db.execute(stmt)).scalar_one_or_none() or "1.0.0"


async def get_taxonomy_tree(
    db: AsyncSession, program: Program | None = None
) -> TaxonomyTreeOut:
    subjects = list((await db.execute(select(Subject).order_by(Subject.order))).scalars().all())
    modules = list((await db.execute(select(Module).order_by(Module.order))).scalars().all())
    topics = list((await db.execute(select(Topic).order_by(Topic.order))).scalars().all())
    subtopics = list((await db.execute(select(Subtopic).order_by(Subtopic.order))).scalars().all())

    if program is not None:
        subj_c, mod_c, top_c, sub_c, sec_c = await _program_counts(db, program)
    else:
        subj_c = mod_c = top_c = sub_c = sec_c = {}

    subtopics_by_topic: dict[uuid.UUID, list[SubtopicOut]] = defaultdict(list)
    for st in subtopics:
        subtopics_by_topic[st.topic_id].append(
            SubtopicOut(
                id=st.id,
                slug=st.slug,
                subject_id=st.subject_id,
                module_id=st.module_id,
                topic_id=st.topic_id,
                name=st.name,
                order=st.order,
                question_count=sub_c.get(st.id, 0) if program else st.question_count,
            )
        )

    topics_by_module: dict[uuid.UUID, list[TopicNodeOut]] = defaultdict(list)
    for t in topics:
        topics_by_module[t.module_id].append(
            TopicNodeOut(
                id=t.id,
                slug=t.slug,
                subject_id=t.subject_id,
                module_id=t.module_id,
                name=t.name,
                order=t.order,
                study_only=t.study_only,
                question_count=top_c.get(t.id, 0) if program else t.question_count,
                secondary_count=sec_c.get(t.id, 0) if program else t.secondary_count,
                subtopics=subtopics_by_topic.get(t.id, []),
            )
        )

    modules_by_subject: dict[uuid.UUID, list[ModuleNodeOut]] = defaultdict(list)
    for m in modules:
        modules_by_subject[m.subject_id].append(
            ModuleNodeOut(
                id=m.id,
                slug=m.slug,
                subject_id=m.subject_id,
                name=m.name,
                order=m.order,
                study_only=m.study_only,
                program_focus=m.program_focus,
                era=m.era,
                ui_collapsed=m.ui_collapsed,
                question_count=mod_c.get(m.id, 0) if program else m.question_count,
                topics=topics_by_module.get(m.id, []),
            )
        )

    subject_nodes = [
        SubjectNodeOut(
            id=s.id,
            slug=s.slug,
            name=s.name,
            order=s.order,
            taxonomy_version=s.taxonomy_version,
            question_formats=list(s.question_formats),
            question_count=subj_c.get(s.id, 0) if program else s.question_count,
            modules=modules_by_subject.get(s.id, []),
        )
        for s in subjects
    ]

    return TaxonomyTreeOut(
        version=await _latest_dataset_version(db),
        program=program,
        subjects=subject_nodes,
    )


async def list_subjects(
    db: AsyncSession, program: Program | None = None
) -> list[SubjectSummaryOut]:
    subjects = list((await db.execute(select(Subject).order_by(Subject.order))).scalars().all())
    subj_c: dict[uuid.UUID, int] = {}
    if program is not None:
        stmt = (
            select(Question.subject_id, func.count(Question.id))
            .join(Exam, Question.exam_id == Exam.id)
            .where(Exam.program == program, Exam.is_published.is_(True))
            .group_by(Question.subject_id)
        )
        subj_c = {sid: int(cnt) for sid, cnt in (await db.execute(stmt)).all()}

    return [
        SubjectSummaryOut(
            id=s.id,
            slug=s.slug,
            name=s.name,
            order=s.order,
            taxonomy_version=s.taxonomy_version,
            question_formats=list(s.question_formats),
            question_count=subj_c.get(s.id, 0) if program else s.question_count,
        )
        for s in subjects
    ]


async def list_topics(
    db: AsyncSession,
    *,
    subject_ref: str | None = None,
    module_ref: str | None = None,
    program: Program | None = None,
    include_study_only: bool = True,
    q: str | None = None,
) -> list[TopicSummaryOut]:
    stmt = (
        select(Topic)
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
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(Topic.name.ilike(pattern) | Topic.slug.ilike(pattern))

    topics = list((await db.execute(stmt)).scalars().all())
    if not topics:
        return []

    top_c: dict[uuid.UUID, int] = {}
    sec_c: dict[uuid.UUID, int] = {}
    if program is not None:
        _, _, top_c, _, sec_c = await _program_counts(db, program)

    return [
        TopicSummaryOut(
            id=t.id,
            slug=t.slug,
            subject_id=t.subject_id,
            module_id=t.module_id,
            name=t.name,
            order=t.order,
            study_only=t.study_only,
            question_count=top_c.get(t.id, 0) if program else t.question_count,
            secondary_count=sec_c.get(t.id, 0) if program else t.secondary_count,
        )
        for t in topics
    ]


async def get_topic_detail(
    db: AsyncSession, topic_ref: str, program: Program | None = None
) -> TopicDetailOut:
    topic = await resolve_topic(db, topic_ref)
    subtopics = list(
        (
            await db.execute(
                select(Subtopic).where(Subtopic.topic_id == topic.id).order_by(Subtopic.order)
            )
        )
        .scalars()
        .all()
    )

    # Difficulty breakdown for this topic (primary questions)
    diff_stmt = (
        select(Question.difficulty, func.count(Question.id))
        .join(Exam, Question.exam_id == Exam.id)
        .where(Question.topic_id == topic.id, Exam.is_published.is_(True))
        .group_by(Question.difficulty)
    )
    if program is not None:
        diff_stmt = diff_stmt.where(Exam.program == program)
    diff_counts = {d.value: int(cnt) for d, cnt in (await db.execute(diff_stmt)).all()}

    if program is not None:
        _, _, top_c, sub_c, sec_c = await _program_counts(db, program)
        q_count = top_c.get(topic.id, 0)
        s_count = sec_c.get(topic.id, 0)
    else:
        sub_c = {}
        q_count = topic.question_count
        s_count = topic.secondary_count

    return TopicDetailOut(
        id=topic.id,
        slug=topic.slug,
        subject_id=topic.subject_id,
        module_id=topic.module_id,
        name=topic.name,
        order=topic.order,
        study_only=topic.study_only,
        question_count=q_count,
        secondary_count=s_count,
        difficulty_counts={d.value: diff_counts.get(d.value, 0) for d in Difficulty},
        subtopics=[
            SubtopicOut(
                id=st.id,
                slug=st.slug,
                subject_id=st.subject_id,
                module_id=st.module_id,
                topic_id=st.topic_id,
                name=st.name,
                order=st.order,
                question_count=sub_c.get(st.id, 0) if program else st.question_count,
            )
            for st in subtopics
        ],
    )


async def get_enums(db: AsyncSession) -> TaxonomyEnumsOut:
    latest_stmt = (
        select(DatasetImport.enums_snapshot)
        .where(DatasetImport.status == "succeeded")
        .order_by(DatasetImport.imported_at.desc())
        .limit(1)
    )
    snap = (await db.execute(latest_stmt)).scalar_one_or_none()
    if isinstance(snap, dict) and snap:
        return TaxonomyEnumsOut(
            difficulties=list(snap.get("difficulties", [d.value for d in Difficulty])),
            programs=list(snap.get("programs", [p.value for p in Program])),
            answer_types=list(snap.get("answer_types", [a.value for a in AnswerType])),
            question_statuses=list(
                snap.get("question_statuses", [s.value for s in QuestionStatus])
            ),
            question_formats=[
                QuestionFormatEnumOut(
                    id=item["id"], subject_ids=list(item.get("subject_ids", []))
                )
                for item in snap.get("question_formats", [])
            ],
            question_types=[
                QuestionTypeEnumOut(id=item["id"], count=int(item.get("count", 0)))
                for item in snap.get("question_types", [])
            ],
        )

    # Fallback when DB has rows without a DatasetImport snapshot
    qt_stmt = (
        select(Question.question_type, func.count(Question.id))
        .group_by(Question.question_type)
        .order_by(Question.question_type)
    )
    qtypes = [
        QuestionTypeEnumOut(id=qt, count=int(cnt)) for qt, cnt in (await db.execute(qt_stmt)).all()
    ]
    subjects = list((await db.execute(select(Subject).order_by(Subject.order))).scalars().all())
    fmt_subjects: dict[str, list[str]] = defaultdict(list)
    for s in subjects:
        for fmt in s.question_formats:
            fmt_subjects[fmt].append(s.slug)

    return TaxonomyEnumsOut(
        difficulties=[d.value for d in Difficulty],
        programs=[p.value for p in Program],
        answer_types=[a.value for a in AnswerType],
        question_statuses=[s.value for s in QuestionStatus],
        question_formats=[
            QuestionFormatEnumOut(id=fmt, subject_ids=sids)
            for fmt, sids in fmt_subjects.items()
        ],
        question_types=qtypes,
    )
