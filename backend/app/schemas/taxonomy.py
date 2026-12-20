import uuid

from pydantic import Field

from app.models.user import Program
from app.schemas.base import CamelModel


class SubtopicOut(CamelModel):
    id: uuid.UUID
    slug: str
    subject_id: uuid.UUID
    module_id: uuid.UUID
    topic_id: uuid.UUID
    name: str
    order: int
    question_count: int


class TopicSummaryOut(CamelModel):
    id: uuid.UUID
    slug: str
    subject_id: uuid.UUID
    module_id: uuid.UUID
    name: str
    order: int
    study_only: bool
    question_count: int
    secondary_count: int


class TopicNodeOut(TopicSummaryOut):
    subtopics: list[SubtopicOut] = Field(default_factory=list)


class TopicDetailOut(TopicNodeOut):
    difficulty_counts: dict[str, int] = Field(default_factory=dict)


class ModuleNodeOut(CamelModel):
    id: uuid.UUID
    slug: str
    subject_id: uuid.UUID
    name: str
    order: int
    study_only: bool
    program_focus: str
    era: str | None = None
    ui_collapsed: bool
    question_count: int
    topics: list[TopicNodeOut] = Field(default_factory=list)


class SubjectSummaryOut(CamelModel):
    id: uuid.UUID
    slug: str
    name: str
    order: int
    taxonomy_version: str
    question_formats: list[str] = Field(default_factory=list)
    question_count: int


class SubjectNodeOut(SubjectSummaryOut):
    modules: list[ModuleNodeOut] = Field(default_factory=list)


class TaxonomyTreeOut(CamelModel):
    version: str
    program: Program | None = None
    subjects: list[SubjectNodeOut] = Field(default_factory=list)


class QuestionFormatEnumOut(CamelModel):
    id: str
    subject_ids: list[str] = Field(default_factory=list)


class QuestionTypeEnumOut(CamelModel):
    id: str
    count: int


class TaxonomyEnumsOut(CamelModel):
    difficulties: list[str]
    programs: list[str]
    answer_types: list[str]
    question_statuses: list[str]
    question_formats: list[QuestionFormatEnumOut] = Field(default_factory=list)
    question_types: list[QuestionTypeEnumOut] = Field(default_factory=list)
