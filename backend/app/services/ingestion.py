"""Idempotent ingestion pipeline for `export/` -> PostgreSQL."""

from __future__ import annotations

import hashlib
import json
import re
import time
import uuid
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.ids import export_uuid
from app.models.content import (
    AccessTier,
    AnswerType,
    DatasetImport,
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
from app.models.taxonomy import Module, Subject, Subtopic, Topic
from app.models.user import Program

DATA_FILES = (
    "taxonomy/subjects.json",
    "taxonomy/modules.json",
    "taxonomy/topics.json",
    "taxonomy/subtopics.json",
    "taxonomy/enums.json",
    "exams.json",
    "sections.json",
    "groups.jsonl",
    "questions.jsonl",
    "solutions.jsonl",
    "question_tags.jsonl",
    "key_terms.jsonl",
)

BATCH_SIZE = 400


class IngestionError(Exception):
    """Raised when an export bundle fails integrity, schema, or reconciliation checks."""


FREE_ARCHIVE_CUTOFF_YEAR = 2014
FREE_LATEST_YEARS_PER_PROGRAM = 2
DEFAULT_MCQ_DURATION_MIN = 90
DEFAULT_FULL_EXAM_DURATION_MIN = 120


def default_exam_access(exams: list[ExamRow]) -> dict[str, AccessTier]:
    """Compute initial access tier per exam (preserved across re-ingests).

    For both BBA and MBA, papers from 2014 and earlier plus the latest 2 distinct
    years are free; intermediate years are premium.
    """
    years_by_program: dict[Program, set[int]] = {}
    for e in exams:
        if e.year is not None:
            years_by_program.setdefault(e.program, set()).add(e.year)

    latest_years: dict[Program, set[int]] = {
        prog: set(sorted(years)[-FREE_LATEST_YEARS_PER_PROGRAM:])
        for prog, years in years_by_program.items()
    }

    result: dict[str, AccessTier] = {}
    for e in exams:
        is_free = (
            e.year is None
            or e.year <= FREE_ARCHIVE_CUTOFF_YEAR
            or e.year in latest_years.get(e.program, set())
        )
        result[e.id] = AccessTier.free if is_free else AccessTier.premium
    return result


def default_exam_duration_min(sections: list[SectionRow]) -> int:
    """Official IBA DU written exam is 120 min (90 min MCQ + 30 min Writing).

    Papers with a writing section default to 120 minutes; MCQ-only papers default to 90.
    """
    has_writing = any(s.subject_id == "writing" for s in sections)
    return DEFAULT_FULL_EXAM_DURATION_MIN if has_writing else DEFAULT_MCQ_DURATION_MIN


# ---------- Strict input validators matching export/schema/*.schema.json ----------


class _StrictRow(BaseModel):
    model_config = ConfigDict(extra="forbid")


class SubjectRow(_StrictRow):
    id: str
    name: str
    order: int
    taxonomy_version: str
    question_formats: list[str]
    question_count: int


class ModuleRow(_StrictRow):
    id: str
    subject_id: str
    name: str
    order: int
    study_only: bool
    program_focus: str
    era: str | None
    ui_collapsed: bool
    question_count: int


class TopicRow(_StrictRow):
    id: str
    subject_id: str
    module_id: str
    name: str
    order: int
    study_only: bool
    question_count: int
    secondary_count: int


class SubtopicRow(_StrictRow):
    id: str
    subject_id: str
    module_id: str
    topic_id: str
    name: str
    order: int
    question_count: int


class ExamRow(_StrictRow):
    id: str
    code: str
    program: Program
    program_name: str
    institute: str | None
    session: str
    year: int | None
    title: str
    time_allowed: str | None
    total_marks: int | str | None
    general_instructions: str | list[str] | None
    question_count: int

    def normalized_total_marks(self) -> str | None:
        if self.total_marks is None:
            return None
        return str(self.total_marks)

    def normalized_general_instructions(self) -> list[str] | None:
        if self.general_instructions is None:
            return None
        if isinstance(self.general_instructions, str):
            return [self.general_instructions]
        return list(self.general_instructions)


# ---------------------------------------------------------------------------
# Metadata tidy-up (G7). The export is generated upstream and is not edited by
# hand, so known OCR/layout artefacts are corrected here at ingestion time.
# ---------------------------------------------------------------------------

_MARKS_RE = re.compile(r"(\d+)\s*marks?\b", re.IGNORECASE)
_QUESTION_COUNT_LINE_RE = re.compile(r"^\s*\d+\s+questions?\s*\.?\s*$", re.IGNORECASE)
_MATH_SECTION_INSTR_RE = re.compile(r"\bfigures\s+are\s+not\s+drawn\s+to\s+scale\b", re.IGNORECASE)
_ROMAN_RE = re.compile(r"\b(part|section)(\s+)([ivx]+)\b", re.IGNORECASE)
_BRACKET_RE = re.compile(r"\s*\[([^\]]+)\]")
_SMALL_WORDS = {"and", "or", "of", "the", "a", "an", "in", "on", "to", "for"}


def _marks_values(text: str | None) -> set[int]:
    if not text:
        return set()
    return {int(m) for m in _MARKS_RE.findall(text)}


def tidy_total_marks(total: str | None, sections: list[SectionRow]) -> str | None:
    """Drop a paper total that is really one section's or part's marks.

    Older BBA papers carry the Mathematics section's "30 marks" as the paper
    total, and some MBA papers carry the Part I MCQ total ("[80 marks]").
    """
    if total is None:
        return None
    values = _marks_values(total) or (
        {int(total)} if str(total).strip().isdigit() else set()
    )
    if not values:
        return total
    sub_totals: set[int] = set()
    for s in sections:
        sub_totals |= _marks_values(s.marks_display)
        sub_totals |= _marks_values(s.part_marks_display)
        sub_totals |= _marks_values(s.part_label)
    if values & sub_totals:
        return None
    return total


def split_general_instructions(
    lines: list[str] | None,
) -> tuple[list[str] | None, str | None]:
    """Tidy paper-level instructions and separate misplaced Section I Math instructions.

    Returns ``(paper_instructions, math_section_instruction)``:
    - Bare section-count lines such as ``"30 Questions"`` are dropped.
    - Older papers (e.g. BBA 2005-2006, BBA 2008-2009, MBA 2000-2001, MBA 2009-2010)
      store Section I Mathematics instructions (``"Solve each of the following problems...
      Figures are not drawn to scale."``) at the paper level; those are moved to the
      first Mathematics section's opening group instead of rendering as paper-wide rules.
    """
    if lines is None:
        return None, None
    kept = [ln.strip() for ln in lines if ln.strip() and not _QUESTION_COUNT_LINE_RE.match(ln)]
    if not kept:
        return None, None
    if any(_MATH_SECTION_INSTR_RE.search(ln) for ln in kept):
        return None, " ".join(kept)
    return kept, None


def tidy_general_instructions(lines: list[str] | None) -> list[str] | None:
    """Remove bare section-count lines and misplaced Math-section instructions."""
    paper_lines, _ = split_general_instructions(lines)
    return paper_lines


def _title_case(text: str) -> str:
    words = text.split(" ")
    out = []
    for i, w in enumerate(words):
        if i > 0 and w.lower() in _SMALL_WORDS:
            out.append(w.lower())
        else:
            out.append(w[:1].upper() + w[1:])
    return " ".join(out)


def tidy_label(label: str | None) -> str | None:
    """Fix casing artefacts: "Section II: language and communication",
    "Part ii: written section"; flatten bracketed marks into "· N marks"."""
    if label is None:
        return None
    text = " ".join(label.split())
    text = _ROMAN_RE.sub(lambda m: f"{m.group(1)}{m.group(2)}{m.group(3).upper()}", text)
    if ":" in text:
        head, _, tail = text.partition(":")
        tail = tail.strip()
        if tail and tail == tail.lower() and any(c.isalpha() for c in tail):
            tail = _title_case(tail)
        text = f"{head}: {tail}" if tail else f"{head}:"
    text = _BRACKET_RE.sub(lambda m: f" · {m.group(1).strip()}", text)
    return text.strip() or None


def tidy_marks_display(text: str | None) -> str | None:
    """Join multi-line marks ("30 Questions\n30 marks") and drop wrapping
    brackets ("[10 Marks]")."""
    if text is None:
        return None
    parts = [p.strip() for p in text.splitlines() if p.strip()]
    joined = " | ".join(parts)
    m = re.fullmatch(r"\[(.+)\]", joined)
    if m:
        joined = m.group(1).strip()
    return joined or None


class SectionRow(_StrictRow):
    id: str
    exam_id: str
    part_no: int
    part_label: str | None
    part_marks_display: str | None
    part_instruction: str | None
    section_no: int
    label: str | None
    marks_display: str | None
    subject_id: str
    order: int
    question_count: int


class TableRow(BaseModel):
    rows: list[Any]
    header: bool | None = None


class GroupSolutionRow(_StrictRow):
    bn_mix: str
    en: str


class GroupRow(_StrictRow):
    id: str
    exam_id: str
    section_id: str
    order: int
    label: str | None
    marks_display: str | None
    instruction: str | None
    passage: str | None
    table: TableRow | None
    word_box: list[str] | None
    image: str | None
    layout: list[str]
    solution: GroupSolutionRow | None
    question_ids: list[str]


class OptionRow(_StrictRow):
    label: str
    text: str | None


class ImageRow(_StrictRow):
    id: str | None = None
    role: str | None = None
    placement: str | None = None
    caption: str | None = None
    src: str
    svg: str | None = None


class QuestionRow(_StrictRow):
    id: str
    exam_id: str
    section_id: str
    group_id: str
    order: int
    number: int | None
    label: str | None
    question_type: str
    stem: str
    options: list[OptionRow]
    table: TableRow | None
    images: list[ImageRow]
    marks: int | str | None
    marks_display: str | None
    status: QuestionStatus
    subject_id: str
    module_id: str
    topic_id: str
    subtopic_id: str
    question_format: str
    difficulty: Difficulty
    answer_type: AnswerType
    hash: str

    def normalized_marks(self) -> int | None:
        if self.marks is None:
            return None
        if isinstance(self.marks, int):
            return self.marks
        stripped = self.marks.strip()
        return int(stripped) if stripped.isdigit() else None


class SolutionFigureRow(_StrictRow):
    src: str
    svg: str | None


class SolutionRow(_StrictRow):
    question_id: str
    answer_type: AnswerType
    correct_options: list[str]
    answer_text: str | None
    bn_mix: str
    en: str
    shortcut_bn_mix: str | None
    shortcut_en: str | None
    figures: list[SolutionFigureRow]


class QuestionTagRow(_StrictRow):
    question_id: str
    role: TagRole
    subject_id: str
    module_id: str
    topic_id: str
    subtopic_id: str | None


class KeyTermRow(_StrictRow):
    term: str
    count: int
    question_ids: list[str]

    @field_validator("term")
    @classmethod
    def _non_empty(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("term must not be empty")
        return v


class ManifestRow(BaseModel):
    dataset: str
    version: str
    generated_at: datetime
    markup: str = ""
    counts: dict[str, Any]
    files: dict[str, str] = Field(default_factory=dict)


@dataclass
class ExportBundle:
    manifest: ManifestRow
    enums: dict[str, Any]
    subjects: list[SubjectRow]
    modules: list[ModuleRow]
    topics: list[TopicRow]
    subtopics: list[SubtopicRow]
    exams: list[ExamRow]
    sections: list[SectionRow]
    groups: list[GroupRow]
    questions: list[QuestionRow]
    solutions: list[SolutionRow]
    question_tags: list[QuestionTagRow]
    key_terms: list[KeyTermRow]


@dataclass
class IngestResult:
    dataset: str
    version: str
    dry_run: bool
    counts: dict[str, int]
    questions_inserted: int = 0
    questions_updated: int = 0
    questions_unchanged: int = 0
    media_verified: int = 0
    duration_ms: int = 0
    import_id: uuid.UUID | None = None
    warnings: list[str] = field(default_factory=list)


# ---------- File loading & preflight verification ----------


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def _read_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def _read_jsonl(path: Path) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    with path.open("r", encoding="utf-8") as f:
        for lineno, line in enumerate(f, start=1):
            stripped = line.strip()
            if not stripped:
                continue
            try:
                rows.append(json.loads(stripped))
            except json.JSONDecodeError as exc:
                raise IngestionError(f"Invalid JSON in {path.name}:{lineno}: {exc}") from exc
    return rows


def load_and_validate_export(
    export_dir: Path,
    *,
    verify_hashes: bool = True,
    verify_media: bool = False,
) -> tuple[ExportBundle, int]:
    """Load `export/` into validated Pydantic models and verify hashes + referential integrity."""
    manifest_path = export_dir / "manifest.json"
    if not manifest_path.is_file():
        raise IngestionError(f"manifest.json not found in {export_dir}")

    manifest = ManifestRow.model_validate(_read_json(manifest_path))

    # 1. Verify data file SHA-256 hashes against manifest
    for rel in DATA_FILES:
        file_path = export_dir / rel
        if not file_path.is_file():
            raise IngestionError(f"Missing required export file: {rel}")
        if verify_hashes and rel in manifest.files:
            actual = _sha256_file(file_path)
            if actual != manifest.files[rel]:
                raise IngestionError(
                    f"SHA-256 mismatch for {rel}: expected {manifest.files[rel]}, got {actual}"
                )

    # 2. Parse & validate every file
    enums = _read_json(export_dir / "taxonomy/enums.json")
    subjects = [
        SubjectRow.model_validate(r) for r in _read_json(export_dir / "taxonomy/subjects.json")
    ]
    modules = [
        ModuleRow.model_validate(r) for r in _read_json(export_dir / "taxonomy/modules.json")
    ]
    topics = [TopicRow.model_validate(r) for r in _read_json(export_dir / "taxonomy/topics.json")]
    subtopics = [
        SubtopicRow.model_validate(r) for r in _read_json(export_dir / "taxonomy/subtopics.json")
    ]
    exams = [ExamRow.model_validate(r) for r in _read_json(export_dir / "exams.json")]
    sections = [SectionRow.model_validate(r) for r in _read_json(export_dir / "sections.json")]
    groups = [GroupRow.model_validate(r) for r in _read_jsonl(export_dir / "groups.jsonl")]
    questions = [QuestionRow.model_validate(r) for r in _read_jsonl(export_dir / "questions.jsonl")]
    solutions = [SolutionRow.model_validate(r) for r in _read_jsonl(export_dir / "solutions.jsonl")]
    question_tags = [
        QuestionTagRow.model_validate(r) for r in _read_jsonl(export_dir / "question_tags.jsonl")
    ]
    key_terms = [KeyTermRow.model_validate(r) for r in _read_jsonl(export_dir / "key_terms.jsonl")]

    bundle = ExportBundle(
        manifest=manifest,
        enums=enums,
        subjects=subjects,
        modules=modules,
        topics=topics,
        subtopics=subtopics,
        exams=exams,
        sections=sections,
        groups=groups,
        questions=questions,
        solutions=solutions,
        question_tags=question_tags,
        key_terms=key_terms,
    )

    # 3. Verify referential integrity in memory
    _verify_referential_integrity(bundle)

    # 4. Verify media files (optional)
    media_verified = 0
    if verify_media:
        media_refs = _collect_media_refs(bundle)
        for rel in sorted(media_refs):
            media_path = export_dir / rel
            if not media_path.is_file():
                raise IngestionError(f"Referenced media file missing on disk: {rel}")
            if verify_hashes and rel in manifest.files:
                actual = _sha256_file(media_path)
                if actual != manifest.files[rel]:
                    raise IngestionError(f"SHA-256 mismatch for media file {rel}")
            media_verified += 1

    return bundle, media_verified


def _verify_referential_integrity(bundle: ExportBundle) -> None:
    subject_slugs = {s.id for s in bundle.subjects}
    module_slugs = {m.id for m in bundle.modules}
    topic_slugs = {t.id for t in bundle.topics}
    subtopic_slugs = {st.id for st in bundle.subtopics}
    exam_slugs = {e.id for e in bundle.exams}
    section_slugs = {s.id for s in bundle.sections}
    group_slugs = {g.id for g in bundle.groups}
    question_slugs = {q.id for q in bundle.questions}

    for m in bundle.modules:
        if m.subject_id not in subject_slugs:
            raise IngestionError(f"Module {m.id} references unknown subject {m.subject_id}")
    for t in bundle.topics:
        if t.subject_id not in subject_slugs or t.module_id not in module_slugs:
            raise IngestionError(f"Topic {t.id} references unknown subject/module")
    for st in bundle.subtopics:
        if (
            st.subject_id not in subject_slugs
            or st.module_id not in module_slugs
            or st.topic_id not in topic_slugs
        ):
            raise IngestionError(f"Subtopic {st.id} references unknown parent taxonomy")
    for s in bundle.sections:
        if s.exam_id not in exam_slugs or s.subject_id not in subject_slugs:
            raise IngestionError(f"Section {s.id} references unknown exam or subject")
    for g in bundle.groups:
        if g.exam_id not in exam_slugs or g.section_id not in section_slugs:
            raise IngestionError(f"Group {g.id} references unknown exam or section")
    for q in bundle.questions:
        if (
            q.exam_id not in exam_slugs
            or q.section_id not in section_slugs
            or q.group_id not in group_slugs
        ):
            raise IngestionError(f"Question {q.id} references unknown exam/section/group")
        if (
            q.subject_id not in subject_slugs
            or q.module_id not in module_slugs
            or q.topic_id not in topic_slugs
            or q.subtopic_id not in subtopic_slugs
        ):
            raise IngestionError(f"Question {q.id} references unknown taxonomy path")

    sol_qids = {s.question_id for s in bundle.solutions}
    if sol_qids != question_slugs:
        missing = len(question_slugs - sol_qids)
        extra = len(sol_qids - question_slugs)
        raise IngestionError(
            f"Solutions do not match questions 1:1 (missing={missing}, extra={extra})"
        )

    seen_tag_pairs: set[tuple[str, str]] = set()
    for tag in bundle.question_tags:
        if tag.question_id not in question_slugs or tag.topic_id not in topic_slugs:
            raise IngestionError(f"QuestionTag references unknown question/topic: {tag}")
        if tag.subtopic_id is not None and tag.subtopic_id not in subtopic_slugs:
            raise IngestionError(f"QuestionTag references unknown subtopic: {tag.subtopic_id}")
        pair = (tag.question_id, tag.topic_id)
        if pair in seen_tag_pairs:
            raise IngestionError(f"Duplicate question_tag pair: {pair}")
        seen_tag_pairs.add(pair)

    seen_norm_terms: set[str] = set()
    for kt in bundle.key_terms:
        norm = kt.term.strip().lower()
        if norm in seen_norm_terms:
            raise IngestionError(f"Duplicate normalized key_term: {norm!r}")
        seen_norm_terms.add(norm)
        for qid in kt.question_ids:
            if qid not in question_slugs:
                raise IngestionError(f"KeyTerm {kt.term!r} references unknown question {qid}")


def _collect_media_refs(bundle: ExportBundle) -> set[str]:
    refs: set[str] = set()
    for g in bundle.groups:
        if g.image:
            refs.add(g.image)
    for q in bundle.questions:
        for img in q.images:
            refs.add(img.src)
            if img.svg:
                refs.add(img.svg)
    for s in bundle.solutions:
        for fig in s.figures:
            refs.add(fig.src)
            if fig.svg:
                refs.add(fig.svg)
    return refs


# ---------- Batched PostgreSQL upserts ----------


def _chunks(rows: list[dict[str, Any]], size: int = BATCH_SIZE) -> list[list[dict[str, Any]]]:
    return [rows[i : i + size] for i in range(0, len(rows), size)]


async def _upsert_returning_map(
    db: AsyncSession,
    model: type[Any],
    rows: list[dict[str, Any]],
    *,
    conflict_col: str,
    update_cols: tuple[str, ...],
) -> dict[str, uuid.UUID]:
    """Upsert rows in batches on `conflict_col` (keeping existing `id`) and return key -> UUID."""
    id_map: dict[str, uuid.UUID] = {}
    if not rows:
        return id_map
    table = model.__table__
    key_column = getattr(table.c, conflict_col)
    for batch in _chunks(rows):
        stmt = pg_insert(table).values(batch)
        stmt = stmt.on_conflict_do_update(
            index_elements=[key_column],
            set_={col: getattr(stmt.excluded, col) for col in update_cols},
        ).returning(key_column, table.c.id)
        res = await db.execute(stmt)
        for key_val, row_id in res.all():
            id_map[str(key_val)] = row_id
    return id_map


async def ingest_export(
    db: AsyncSession | None,
    export_dir: Path,
    *,
    dry_run: bool = False,
    verify_hashes: bool = True,
    verify_media: bool = False,
    force: bool = False,
) -> IngestResult:
    """Validate and idempotently ingest an `export/` folder into PostgreSQL."""
    t0 = time.perf_counter()
    bundle, media_verified = load_and_validate_export(
        export_dir, verify_hashes=verify_hashes, verify_media=verify_media
    )

    counts = {
        "subjects": len(bundle.subjects),
        "modules": len(bundle.modules),
        "topics": len(bundle.topics),
        "subtopics": len(bundle.subtopics),
        "exams": len(bundle.exams),
        "sections": len(bundle.sections),
        "groups": len(bundle.groups),
        "questions": len(bundle.questions),
        "solutions": len(bundle.solutions),
        "question_tags": len(bundle.question_tags),
        "key_terms": len(bundle.key_terms),
    }

    if dry_run:
        return IngestResult(
            dataset=bundle.manifest.dataset,
            version=bundle.manifest.version,
            dry_run=True,
            counts=counts,
            media_verified=media_verified,
            duration_ms=int((time.perf_counter() - t0) * 1000),
        )

    if db is None:
        raise IngestionError("Database session is required when dry_run=False")

    # 1. Taxonomy upserts (subjects -> modules -> topics -> subtopics)
    subject_ids = await _upsert_returning_map(
        db,
        Subject,
        [
            {
                "id": export_uuid("subject", s.id),
                "slug": s.id,
                "name": s.name,
                "order": s.order,
                "taxonomy_version": s.taxonomy_version,
                "question_formats": s.question_formats,
                "question_count": s.question_count,
            }
            for s in bundle.subjects
        ],
        conflict_col="slug",
        update_cols=("name", "order", "taxonomy_version", "question_formats", "question_count"),
    )

    module_ids = await _upsert_returning_map(
        db,
        Module,
        [
            {
                "id": export_uuid("module", m.id),
                "slug": m.id,
                "subject_id": subject_ids[m.subject_id],
                "name": m.name,
                "order": m.order,
                "study_only": m.study_only,
                "program_focus": m.program_focus,
                "era": m.era,
                "ui_collapsed": m.ui_collapsed,
                "question_count": m.question_count,
            }
            for m in bundle.modules
        ],
        conflict_col="slug",
        update_cols=(
            "subject_id",
            "name",
            "order",
            "study_only",
            "program_focus",
            "era",
            "ui_collapsed",
            "question_count",
        ),
    )

    topic_ids = await _upsert_returning_map(
        db,
        Topic,
        [
            {
                "id": export_uuid("topic", t.id),
                "slug": t.id,
                "subject_id": subject_ids[t.subject_id],
                "module_id": module_ids[t.module_id],
                "name": t.name,
                "order": t.order,
                "study_only": t.study_only,
                "question_count": t.question_count,
                "secondary_count": t.secondary_count,
            }
            for t in bundle.topics
        ],
        conflict_col="slug",
        update_cols=(
            "subject_id",
            "module_id",
            "name",
            "order",
            "study_only",
            "question_count",
            "secondary_count",
        ),
    )

    subtopic_ids = await _upsert_returning_map(
        db,
        Subtopic,
        [
            {
                "id": export_uuid("subtopic", st.id),
                "slug": st.id,
                "subject_id": subject_ids[st.subject_id],
                "module_id": module_ids[st.module_id],
                "topic_id": topic_ids[st.topic_id],
                "name": st.name,
                "order": st.order,
                "question_count": st.question_count,
            }
            for st in bundle.subtopics
        ],
        conflict_col="slug",
        update_cols=("subject_id", "module_id", "topic_id", "name", "order", "question_count"),
    )

    # 2. Exams (sets initial access & duration_min on insert; preserves platform-owned
    # access, duration_min, marking_scheme, is_published across re-ingests)
    sections_by_exam: dict[str, list[SectionRow]] = {}
    for s in bundle.sections:
        sections_by_exam.setdefault(s.exam_id, []).append(s)

    access_by_exam = default_exam_access(bundle.exams)

    paper_instructions_by_exam: dict[str, list[str] | None] = {}
    relocated_math_instr_by_exam: dict[str, str] = {}
    for e in bundle.exams:
        paper_lines, math_instr = split_general_instructions(e.normalized_general_instructions())
        paper_instructions_by_exam[e.id] = paper_lines
        if math_instr:
            relocated_math_instr_by_exam[e.id] = math_instr

    exam_ids = await _upsert_returning_map(
        db,
        Exam,
        [
            {
                "id": export_uuid("exam", e.id),
                "slug": e.id,
                "code": e.code,
                "program": e.program,
                "program_name": e.program_name,
                "institute": e.institute,
                "session": e.session,
                "year": e.year,
                "title": e.title,
                "time_allowed": e.time_allowed,
                "total_marks": tidy_total_marks(
                    e.normalized_total_marks(), sections_by_exam.get(e.id, [])
                ),
                "general_instructions": paper_instructions_by_exam[e.id],
                "question_count": e.question_count,
                "access": access_by_exam[e.id],
                "duration_min": default_exam_duration_min(sections_by_exam.get(e.id, [])),
            }
            for e in bundle.exams
        ],
        conflict_col="slug",
        update_cols=(
            "code",
            "program",
            "program_name",
            "institute",
            "session",
            "year",
            "title",
            "time_allowed",
            "total_marks",
            "general_instructions",
            "question_count",
        ),
    )

    # 3. Sections
    section_ids = await _upsert_returning_map(
        db,
        Section,
        [
            {
                "id": export_uuid("section", s.id),
                "slug": s.id,
                "exam_id": exam_ids[s.exam_id],
                "part_no": s.part_no,
                "part_label": tidy_label(s.part_label),
                "part_marks_display": tidy_marks_display(s.part_marks_display),
                "part_instruction": s.part_instruction,
                "section_no": s.section_no,
                "label": tidy_label(s.label),
                "marks_display": tidy_marks_display(s.marks_display),
                "subject_id": subject_ids[s.subject_id],
                "order": s.order,
                "question_count": s.question_count,
            }
            for s in bundle.sections
        ],
        conflict_col="slug",
        update_cols=(
            "exam_id",
            "part_no",
            "part_label",
            "part_marks_display",
            "part_instruction",
            "section_no",
            "label",
            "marks_display",
            "subject_id",
            "order",
            "question_count",
        ),
    )

    # 4. Question Groups
    relocated_instr_by_group: dict[str, str] = {}
    if relocated_math_instr_by_exam:
        groups_by_section: dict[str, list[GroupRow]] = {}
        for g in bundle.groups:
            groups_by_section.setdefault(g.section_id, []).append(g)
        for exam_slug, math_instr in relocated_math_instr_by_exam.items():
            math_secs = sorted(
                (s for s in sections_by_exam.get(exam_slug, []) if s.subject_id == "mathematics"),
                key=lambda s: s.order,
            )
            if not math_secs:
                continue
            sec_groups = sorted(
                groups_by_section.get(math_secs[0].id, []),
                key=lambda g: g.order,
            )
            if sec_groups and not sec_groups[0].instruction:
                relocated_instr_by_group[sec_groups[0].id] = math_instr

    group_ids = await _upsert_returning_map(
        db,
        QuestionGroup,
        [
            {
                "id": export_uuid("group", g.id),
                "slug": g.id,
                "exam_id": exam_ids[g.exam_id],
                "section_id": section_ids[g.section_id],
                "order": g.order,
                "label": g.label,
                "marks_display": g.marks_display,
                "instruction": g.instruction or relocated_instr_by_group.get(g.id),
                "passage": g.passage,
                "table": g.table.model_dump() if g.table else None,
                "word_box": g.word_box,
                "image": g.image,
                "layout": g.layout,
                "solution": g.solution.model_dump() if g.solution else None,
            }
            for g in bundle.groups
        ],
        conflict_col="slug",
        update_cols=(
            "exam_id",
            "section_id",
            "order",
            "label",
            "marks_display",
            "instruction",
            "passage",
            "table",
            "word_box",
            "image",
            "layout",
            "solution",
        ),
    )

    # 5. Questions (hash-driven incremental delta)
    existing_q_res = await db.execute(select(Question.slug, Question.id, Question.content_hash))
    existing_q: dict[str, tuple[uuid.UUID, str]] = {
        slug: (qid, qhash) for slug, qid, qhash in existing_q_res.all()
    }

    q_inserted = 0
    q_updated = 0
    q_unchanged = 0
    question_ids: dict[str, uuid.UUID] = {}
    q_rows_to_upsert: list[dict[str, Any]] = []
    changed_q_slugs: set[str] = set()

    for q in bundle.questions:
        prev = existing_q.get(q.id)
        if prev is None:
            q_inserted += 1
            changed_q_slugs.add(q.id)
        elif force or prev[1] != q.hash:
            q_updated += 1
            changed_q_slugs.add(q.id)
        else:
            q_unchanged += 1
            question_ids[q.id] = prev[0]
            continue

        q_rows_to_upsert.append(
            {
                "id": export_uuid("question", q.id),
                "slug": q.id,
                "exam_id": exam_ids[q.exam_id],
                "section_id": section_ids[q.section_id],
                "group_id": group_ids[q.group_id],
                "order": q.order,
                "number": q.number,
                "label": q.label,
                "question_type": q.question_type,
                "question_format": q.question_format,
                "stem": q.stem,
                "options": [opt.model_dump() for opt in q.options],
                "table": q.table.model_dump() if q.table else None,
                "images": [img.model_dump() for img in q.images],
                "marks": q.normalized_marks(),
                "marks_display": q.marks_display,
                "status": q.status,
                "difficulty": q.difficulty,
                "answer_type": q.answer_type,
                "subject_id": subject_ids[q.subject_id],
                "module_id": module_ids[q.module_id],
                "topic_id": topic_ids[q.topic_id],
                "subtopic_id": subtopic_ids[q.subtopic_id],
                "hash": q.hash,
            }
        )

    if q_rows_to_upsert:
        upserted_q_ids = await _upsert_returning_map(
            db,
            Question,
            q_rows_to_upsert,
            conflict_col="slug",
            update_cols=(
                "exam_id",
                "section_id",
                "group_id",
                "order",
                "number",
                "label",
                "question_type",
                "question_format",
                "stem",
                "options",
                "table",
                "images",
                "marks",
                "marks_display",
                "status",
                "difficulty",
                "answer_type",
                "subject_id",
                "module_id",
                "topic_id",
                "subtopic_id",
                "hash",
            ),
        )
        question_ids.update(upserted_q_ids)

    # 6. Solutions (upsert for changed questions, or all if force)
    sol_rows = [
        {
            "id": export_uuid("solution", s.question_id),
            "question_id": question_ids[s.question_id],
            "answer_type": s.answer_type,
            "correct_options": s.correct_options,
            "answer_text": s.answer_text,
            "bn_mix": s.bn_mix,
            "en": s.en,
            "shortcut_bn_mix": s.shortcut_bn_mix,
            "shortcut_en": s.shortcut_en,
            "figures": [fig.model_dump() for fig in s.figures],
        }
        for s in bundle.solutions
        if force or s.question_id in changed_q_slugs
    ]
    if sol_rows:
        sol_table = Solution.__table__
        for batch in _chunks(sol_rows):
            stmt = pg_insert(sol_table).values(batch)
            stmt = stmt.on_conflict_do_update(
                index_elements=[sol_table.c.question_id],
                set_={
                    col: getattr(stmt.excluded, col)
                    for col in (
                        "answer_type",
                        "correct_options",
                        "answer_text",
                        "bn_mix",
                        "en",
                        "shortcut_bn_mix",
                        "shortcut_en",
                        "figures",
                    )
                },
            )
            await db.execute(stmt)

    # 7. Question Tags (replace tags for changed questions cleanly)
    if changed_q_slugs:
        changed_q_uuids = [question_ids[slug] for slug in changed_q_slugs]
        for i in range(0, len(changed_q_uuids), BATCH_SIZE):
            await db.execute(
                delete(QuestionTag).where(
                    QuestionTag.question_id.in_(changed_q_uuids[i : i + BATCH_SIZE])
                )
            )
        tag_rows = [
            {
                "question_id": question_ids[tag.question_id],
                "topic_id": topic_ids[tag.topic_id],
                "role": tag.role,
                "subject_id": subject_ids[tag.subject_id],
                "module_id": module_ids[tag.module_id],
                "subtopic_id": subtopic_ids[tag.subtopic_id] if tag.subtopic_id else None,
            }
            for tag in bundle.question_tags
            if tag.question_id in changed_q_slugs
        ]
        if tag_rows:
            tag_table = QuestionTag.__table__
            for batch in _chunks(tag_rows):
                stmt = pg_insert(tag_table).values(batch).on_conflict_do_nothing()
                await db.execute(stmt)

    # 8. Key Terms & Key Term Questions
    key_term_ids = await _upsert_returning_map(
        db,
        KeyTerm,
        [
            {
                "id": export_uuid("key_term", kt.term.strip().lower()),
                "term": kt.term,
                "normalized_term": kt.term.strip().lower(),
                "question_count": kt.count,
            }
            for kt in bundle.key_terms
        ],
        conflict_col="normalized_term",
        update_cols=("term", "question_count"),
    )

    if key_term_ids:
        # Rebuild links for imported key terms (idempotent & removes stale links if a term changed)
        kt_uuids = list(key_term_ids.values())
        for i in range(0, len(kt_uuids), BATCH_SIZE):
            await db.execute(
                delete(KeyTermQuestion).where(
                    KeyTermQuestion.key_term_id.in_(kt_uuids[i : i + BATCH_SIZE])
                )
            )
        ktq_rows = [
            {
                "key_term_id": key_term_ids[kt.term.strip().lower()],
                "question_id": question_ids[qid],
            }
            for kt in bundle.key_terms
            for qid in kt.question_ids
        ]
        if ktq_rows:
            ktq_table = KeyTermQuestion.__table__
            for batch in _chunks(ktq_rows):
                await db.execute(pg_insert(ktq_table).values(batch).on_conflict_do_nothing())

    # 9. Reconcile counts in DB (>= bundle counts in case extra CMS rows exist later)
    await _reconcile_counts(db, counts)

    duration_ms = int((time.perf_counter() - t0) * 1000)
    import_stats = {
        "questions_inserted": q_inserted,
        "questions_updated": q_updated,
        "questions_unchanged": q_unchanged,
        "media_verified": media_verified,
        "duration_ms": duration_ms,
        "force": force,
    }
    import_row = DatasetImport(
        dataset=bundle.manifest.dataset,
        version=bundle.manifest.version,
        generated_at=bundle.manifest.generated_at,
        status="succeeded",
        counts=bundle.manifest.counts,
        file_hashes=bundle.manifest.files,
        enums_snapshot=bundle.enums,
        import_stats=import_stats,
    )
    db.add(import_row)
    await db.flush()
    import_id = import_row.id
    await db.commit()

    return IngestResult(
        dataset=bundle.manifest.dataset,
        version=bundle.manifest.version,
        dry_run=False,
        counts=counts,
        questions_inserted=q_inserted,
        questions_updated=q_updated,
        questions_unchanged=q_unchanged,
        media_verified=media_verified,
        duration_ms=duration_ms,
        import_id=import_id,
    )


async def _reconcile_counts(db: AsyncSession, expected: dict[str, int]) -> None:
    checks: list[tuple[str, type[Any]]] = [
        ("subjects", Subject),
        ("modules", Module),
        ("topics", Topic),
        ("subtopics", Subtopic),
        ("exams", Exam),
        ("sections", Section),
        ("groups", QuestionGroup),
        ("questions", Question),
        ("solutions", Solution),
        ("question_tags", QuestionTag),
        ("key_terms", KeyTerm),
    ]
    for name, model in checks:
        actual = int((await db.execute(select(func.count()).select_from(model))).scalar_one())
        if actual < expected[name]:
            raise IngestionError(
                f"Post-ingest count mismatch for {name}: expected >= {expected[name]}, got {actual}"
            )


ImportStatus = Literal["running", "succeeded", "failed"]
