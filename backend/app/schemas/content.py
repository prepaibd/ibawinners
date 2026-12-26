import uuid
from typing import Any

from pydantic import Field

from app.models.content import AccessTier, AnswerType, Difficulty, QuestionStatus
from app.models.user import Program
from app.schemas.base import CamelModel


class MarkingSchemeOut(CamelModel):
    correct: float = 1.0
    wrong: float = -0.25
    blank: float = 0.0


class TableDataOut(CamelModel):
    rows: list[Any]
    header: bool | None = None


class QuestionOptionOut(CamelModel):
    label: str
    text: str | None = None


class QuestionImageOut(CamelModel):
    id: str | None = None
    role: str | None = None
    placement: str | None = None
    caption: str | None = None
    src: str
    svg: str | None = None


class SolutionFigureOut(CamelModel):
    src: str
    svg: str | None = None


class GroupSolutionOut(CamelModel):
    bn_mix: str
    en: str


class SectionSummaryOut(CamelModel):
    id: uuid.UUID
    slug: str
    part_no: int
    part_label: str | None = None
    section_no: int
    label: str | None = None
    marks_display: str | None = None
    subject_id: uuid.UUID
    subject_slug: str
    order: int
    question_count: int


class SectionDetailOut(SectionSummaryOut):
    part_marks_display: str | None = None
    part_instruction: str | None = None
    group_ids: list[uuid.UUID] = Field(default_factory=list)


class ExamSummaryOut(CamelModel):
    id: uuid.UUID
    slug: str
    code: str
    program: Program
    program_name: str
    institute: str | None = None
    session: str
    year: int | None = None
    title: str
    time_allowed: str | None = None
    total_marks: str | None = None
    question_count: int
    access: AccessTier
    duration_min: int
    marking_scheme: MarkingSchemeOut
    sections: list[SectionSummaryOut] = Field(default_factory=list)


class GroupOut(CamelModel):
    """Exam-safe group payload (deliberately omits `solution`)."""

    id: uuid.UUID
    slug: str
    exam_id: uuid.UUID
    section_id: uuid.UUID
    order: int
    label: str | None = None
    marks_display: str | None = None
    instruction: str | None = None
    passage: str | None = None
    table: TableDataOut | None = None
    word_box: list[str] | None = None
    image: str | None = None
    layout: list[str] = Field(default_factory=list)
    question_ids: list[uuid.UUID] = Field(default_factory=list)


class QuestionOut(CamelModel):
    """Exam-safe question payload (deliberately omits answer key & solution)."""

    id: uuid.UUID
    slug: str
    exam_id: uuid.UUID
    section_id: uuid.UUID
    group_id: uuid.UUID
    order: int
    number: int | None = None
    label: str | None = None
    question_type: str
    question_format: str
    stem: str
    options: list[QuestionOptionOut] = Field(default_factory=list)
    table: TableDataOut | None = None
    images: list[QuestionImageOut] = Field(default_factory=list)
    marks: int | None = None
    marks_display: str | None = None
    status: QuestionStatus
    difficulty: Difficulty
    answer_type: AnswerType
    subject_id: uuid.UUID
    module_id: uuid.UUID
    topic_id: uuid.UUID
    subtopic_id: uuid.UUID


class ExamDetailOut(ExamSummaryOut):
    general_instructions: list[str] | None = None
    sections_detail: list[SectionDetailOut] = Field(default_factory=list)
    groups: list[GroupOut] = Field(default_factory=list)
    questions: list[QuestionOut] = Field(default_factory=list)


class ExamQuestionStatOut(CamelModel):
    section_id: uuid.UUID
    difficulty: Difficulty
    question_type: str
    answer_type: AnswerType
    status: QuestionStatus
    topic_id: uuid.UUID
    subtopic_id: uuid.UUID


class ExamAnalyticsOut(ExamSummaryOut):
    """Content-safe exam overview and topic/difficulty stats (no stems, options, or passages)."""

    general_instructions: list[str] | None = None
    sections_detail: list[SectionDetailOut] = Field(default_factory=list)
    question_stats: list[ExamQuestionStatOut] = Field(default_factory=list)


class QuestionExamMetaOut(CamelModel):
    id: uuid.UUID
    slug: str
    title: str
    program: Program
    year: int | None = None
    session: str


class QuestionDetailOut(QuestionOut):
    exam: QuestionExamMetaOut
    section_label: str | None = None
    group: GroupOut
    secondary_topic_ids: list[uuid.UUID] = Field(default_factory=list)
    secondary_topic_slugs: list[str] = Field(default_factory=list)
    key_terms: list[str] = Field(default_factory=list)


class SolutionOut(CamelModel):
    id: uuid.UUID
    question_id: uuid.UUID
    question_slug: str
    answer_type: AnswerType
    correct_options: list[str] = Field(default_factory=list)
    answer_text: str | None = None
    bn_mix: str
    en: str
    shortcut_bn_mix: str | None = None
    shortcut_en: str | None = None
    figures: list[SolutionFigureOut] = Field(default_factory=list)


class QuestionSolutionResponse(CamelModel):
    solution: SolutionOut
    group_solution: GroupSolutionOut | None = None


class KeyTermSummaryOut(CamelModel):
    id: uuid.UUID
    term: str
    normalized_term: str
    question_count: int


class KeyTermDetailOut(KeyTermSummaryOut):
    questions: list[QuestionOut] = Field(default_factory=list)
