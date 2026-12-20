import enum
import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean,
    Computed,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, TSVECTOR, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin
from app.models.user import Program


def _enum(e: type[enum.Enum], name: str, *, create_type: bool = True) -> Enum:
    return Enum(
        e,
        name=name,
        create_type=create_type,
        values_callable=lambda x: [m.value for m in x],
    )


class AccessTier(enum.StrEnum):
    free = "free"
    premium = "premium"


class Difficulty(enum.StrEnum):
    easy = "easy"
    medium = "medium"
    hard = "hard"


class AnswerType(enum.StrEnum):
    single_choice = "single_choice"
    multi_choice = "multi_choice"
    free_response = "free_response"
    open_ended = "open_ended"


class QuestionStatus(enum.StrEnum):
    ok = "ok"
    question_error = "question_error"


class TagRole(enum.StrEnum):
    primary = "primary"
    secondary = "secondary"


DEFAULT_MARKING_SCHEME: dict[str, float] = {"correct": 1.0, "wrong": -0.25, "blank": 0.0}


class Exam(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "exams"
    __table_args__ = (
        Index("ix_exams_program_year", "program", text("year DESC")),
        Index("ix_exams_year", "year"),
    )

    # Export-owned fields
    slug: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    code: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    program: Mapped[Program] = mapped_column(
        _enum(Program, "program", create_type=False), nullable=False
    )
    program_name: Mapped[str] = mapped_column(String(32), nullable=False)
    institute: Mapped[str | None] = mapped_column(String(100), nullable=True)
    session: Mapped[str] = mapped_column(String(64), nullable=False)
    year: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    time_allowed: Mapped[str | None] = mapped_column(String(64), nullable=True)
    total_marks: Mapped[str | None] = mapped_column(String(64), nullable=True)
    general_instructions: Mapped[list[str] | None] = mapped_column(JSONB, nullable=True)
    question_count: Mapped[int] = mapped_column(
        Integer, default=0, server_default="0", nullable=False
    )

    # Platform-owned fields (preserved across export re-ingests)
    access: Mapped[AccessTier] = mapped_column(
        _enum(AccessTier, "access_tier"),
        default=AccessTier.free,
        server_default=AccessTier.free.value,
        nullable=False,
    )
    duration_min: Mapped[int] = mapped_column(
        SmallInteger, default=90, server_default="90", nullable=False
    )
    marking_scheme: Mapped[dict] = mapped_column(
        JSONB,
        default=lambda: dict(DEFAULT_MARKING_SCHEME),
        server_default=text('\'{"correct": 1, "wrong": -0.25, "blank": 0}\'::jsonb'),
        nullable=False,
    )
    is_published: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default="true", nullable=False
    )

    sections: Mapped[list["Section"]] = relationship(
        back_populates="exam", order_by="Section.order"
    )


class Section(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "sections"
    __table_args__ = (
        Index("ix_sections_exam_order", "exam_id", "order"),
        Index("ix_sections_subject_id", "subject_id"),
    )

    slug: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    exam_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("exams.id", ondelete="CASCADE"), nullable=False
    )
    part_no: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    part_label: Mapped[str | None] = mapped_column(String(160), nullable=True)
    part_marks_display: Mapped[str | None] = mapped_column(String(120), nullable=True)
    part_instruction: Mapped[str | None] = mapped_column(Text, nullable=True)
    section_no: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    label: Mapped[str | None] = mapped_column(String(200), nullable=True)
    marks_display: Mapped[str | None] = mapped_column(String(120), nullable=True)
    subject_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("subjects.id", ondelete="RESTRICT"), nullable=False
    )
    order: Mapped[int] = mapped_column("order", SmallInteger, nullable=False)
    question_count: Mapped[int] = mapped_column(
        Integer, default=0, server_default="0", nullable=False
    )

    exam: Mapped[Exam] = relationship(back_populates="sections")
    groups: Mapped[list["QuestionGroup"]] = relationship(
        back_populates="section", order_by="QuestionGroup.order"
    )


class QuestionGroup(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "question_groups"
    __table_args__ = (
        Index("ix_question_groups_exam_id", "exam_id"),
        Index("ix_question_groups_section_order", "section_id", "order"),
    )

    slug: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    exam_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("exams.id", ondelete="CASCADE"), nullable=False
    )
    section_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("sections.id", ondelete="CASCADE"), nullable=False
    )
    order: Mapped[int] = mapped_column("order", SmallInteger, nullable=False)
    label: Mapped[str | None] = mapped_column(String(160), nullable=True)
    marks_display: Mapped[str | None] = mapped_column(String(120), nullable=True)
    instruction: Mapped[str | None] = mapped_column(Text, nullable=True)
    passage: Mapped[str | None] = mapped_column(Text, nullable=True)
    table_data: Mapped[dict | None] = mapped_column("table", JSONB, nullable=True)
    word_box: Mapped[list[str] | None] = mapped_column(JSONB, nullable=True)
    image: Mapped[str | None] = mapped_column(String(255), nullable=True)
    layout: Mapped[list[str]] = mapped_column(
        JSONB, default=list, server_default=text("'[]'::jsonb"), nullable=False
    )
    # Shared puzzle setup solution {"bn_mix": ..., "en": ...}; omitted on exam endpoints.
    solution: Mapped[dict | None] = mapped_column(JSONB, nullable=True)

    section: Mapped[Section] = relationship(back_populates="groups")
    questions: Mapped[list["Question"]] = relationship(
        back_populates="group", order_by="Question.order"
    )


class Question(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "questions"
    __table_args__ = (
        Index("ix_questions_exam_order", "exam_id", "order"),
        Index("ix_questions_section_order", "section_id", "order"),
        Index("ix_questions_group_order", "group_id", "order"),
        Index("ix_questions_taxonomy", "subject_id", "module_id", "topic_id", "subtopic_id"),
        Index("ix_questions_topic_difficulty", "topic_id", "difficulty"),
        Index("ix_questions_question_type", "question_type"),
        Index("ix_questions_question_format", "question_format"),
        Index("ix_questions_difficulty", "difficulty"),
        Index("ix_questions_answer_type", "answer_type"),
        Index("ix_questions_search_vector", "search_vector", postgresql_using="gin"),
    )

    slug: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    exam_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("exams.id", ondelete="CASCADE"), nullable=False
    )
    section_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("sections.id", ondelete="CASCADE"), nullable=False
    )
    group_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("question_groups.id", ondelete="CASCADE"), nullable=False
    )
    order: Mapped[int] = mapped_column("order", SmallInteger, nullable=False)
    number: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    label: Mapped[str | None] = mapped_column(String(120), nullable=True)
    question_type: Mapped[str] = mapped_column(String(64), nullable=False)
    question_format: Mapped[str] = mapped_column(String(64), nullable=False)
    stem: Mapped[str] = mapped_column(Text, default="", server_default="", nullable=False)
    options: Mapped[list[dict]] = mapped_column(
        JSONB, default=list, server_default=text("'[]'::jsonb"), nullable=False
    )
    table_data: Mapped[dict | None] = mapped_column("table", JSONB, nullable=True)
    images: Mapped[list[dict]] = mapped_column(
        JSONB, default=list, server_default=text("'[]'::jsonb"), nullable=False
    )
    marks: Mapped[int | None] = mapped_column(SmallInteger, nullable=True)
    marks_display: Mapped[str | None] = mapped_column(String(64), nullable=True)
    status: Mapped[QuestionStatus] = mapped_column(
        _enum(QuestionStatus, "question_status"),
        default=QuestionStatus.ok,
        server_default=QuestionStatus.ok.value,
        nullable=False,
    )
    difficulty: Mapped[Difficulty] = mapped_column(_enum(Difficulty, "difficulty"), nullable=False)
    answer_type: Mapped[AnswerType] = mapped_column(
        _enum(AnswerType, "answer_type"), nullable=False
    )

    # Primary taxonomy path
    subject_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("subjects.id", ondelete="RESTRICT"), nullable=False
    )
    module_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("modules.id", ondelete="RESTRICT"), nullable=False
    )
    topic_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("topics.id", ondelete="RESTRICT"), nullable=False
    )
    subtopic_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("subtopics.id", ondelete="RESTRICT"), nullable=False
    )

    content_hash: Mapped[str] = mapped_column("hash", String(32), nullable=False)
    search_vector: Mapped[str | None] = mapped_column(
        TSVECTOR,
        Computed("to_tsvector('english', coalesce(stem, ''))", persisted=True),
        nullable=True,
    )

    group: Mapped[QuestionGroup] = relationship(back_populates="questions")
    solution: Mapped["Solution | None"] = relationship(
        back_populates="question", uselist=False, passive_deletes=True
    )


class Solution(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "solutions"

    question_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("questions.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
    )
    answer_type: Mapped[AnswerType] = mapped_column(
        _enum(AnswerType, "answer_type", create_type=False), nullable=False
    )
    correct_options: Mapped[list[str]] = mapped_column(
        JSONB, default=list, server_default=text("'[]'::jsonb"), nullable=False
    )
    answer_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    bn_mix: Mapped[str] = mapped_column(Text, nullable=False)
    en: Mapped[str] = mapped_column(Text, nullable=False)
    shortcut_bn_mix: Mapped[str | None] = mapped_column(Text, nullable=True)
    shortcut_en: Mapped[str | None] = mapped_column(Text, nullable=True)
    figures: Mapped[list[dict]] = mapped_column(
        JSONB, default=list, server_default=text("'[]'::jsonb"), nullable=False
    )

    question: Mapped[Question] = relationship(back_populates="solution")


class QuestionTag(Base):
    """Primary and secondary topic links for a question (composite UUID PK)."""

    __tablename__ = "question_tags"
    __table_args__ = (
        Index("ix_question_tags_topic_role", "topic_id", "role", "question_id"),
        Index("ix_question_tags_module_role", "module_id", "role"),
        Index(
            "ix_question_tags_subtopic",
            "subtopic_id",
            postgresql_where=text("subtopic_id IS NOT NULL"),
        ),
    )

    question_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("questions.id", ondelete="CASCADE"), primary_key=True
    )
    topic_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("topics.id", ondelete="CASCADE"), primary_key=True
    )
    role: Mapped[TagRole] = mapped_column(_enum(TagRole, "tag_role"), nullable=False)
    subject_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("subjects.id", ondelete="RESTRICT"), nullable=False
    )
    module_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("modules.id", ondelete="RESTRICT"), nullable=False
    )
    subtopic_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("subtopics.id", ondelete="RESTRICT"), nullable=True
    )


class KeyTerm(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "key_terms"
    __table_args__ = (
        Index("ix_key_terms_count_term", text("question_count DESC"), "term"),
        Index(
            "ix_key_terms_normalized_prefix",
            "normalized_term",
            postgresql_ops={"normalized_term": "varchar_pattern_ops"},
        ),
    )

    term: Mapped[str] = mapped_column(String(120), unique=True, nullable=False)
    normalized_term: Mapped[str] = mapped_column(String(120), unique=True, nullable=False)
    question_count: Mapped[int] = mapped_column(
        Integer, default=0, server_default="0", nullable=False
    )


class KeyTermQuestion(Base):
    """Many-to-many link between key terms and questions (composite UUID PK)."""

    __tablename__ = "key_term_questions"
    __table_args__ = (Index("ix_key_term_questions_question_id", "question_id"),)

    key_term_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("key_terms.id", ondelete="CASCADE"), primary_key=True
    )
    question_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("questions.id", ondelete="CASCADE"), primary_key=True
    )


class DatasetImport(UUIDPrimaryKeyMixin, Base):
    """Audit log and manifest snapshot for every `export/` ingestion run."""

    __tablename__ = "dataset_imports"
    __table_args__ = (Index("ix_dataset_imports_imported_at", text("imported_at DESC")),)

    dataset: Mapped[str] = mapped_column(String(100), nullable=False)
    version: Mapped[str] = mapped_column(String(32), nullable=False)
    generated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False)
    counts: Mapped[dict] = mapped_column(JSONB, nullable=False)
    file_hashes: Mapped[dict] = mapped_column(JSONB, nullable=False)
    enums_snapshot: Mapped[dict] = mapped_column(JSONB, nullable=False)
    import_stats: Mapped[dict] = mapped_column(
        JSONB, default=dict, server_default=text("'{}'::jsonb"), nullable=False
    )
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    imported_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
