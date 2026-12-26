import enum
import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin
from app.models.content import DEFAULT_MARKING_SCHEME


def _enum(e: type[enum.Enum], name: str, *, create_type: bool = True) -> Enum:
    return Enum(
        e,
        name=name,
        create_type=create_type,
        values_callable=lambda x: [m.value for m in x],
    )


class AttemptKind(enum.StrEnum):
    exam = "exam"
    section = "section"
    topic = "topic"
    subtopic = "subtopic"
    custom = "custom"
    mistake_retry = "mistake_retry"


class AttemptStatus(enum.StrEnum):
    in_progress = "in_progress"
    submitted = "submitted"
    abandoned = "abandoned"


class PracticeResult(enum.StrEnum):
    correct = "correct"
    wrong = "wrong"
    revealed = "revealed"
    done = "done"


class BookmarkItemType(enum.StrEnum):
    question = "question"
    topic = "topic"
    key_term = "key_term"


class Attempt(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """A timed (or custom) test attempt with snapshotted question order and marking scheme."""

    __tablename__ = "attempts"
    __table_args__ = (
        Index("ix_attempts_user_status_started", "user_id", "status", text("started_at DESC")),
        Index("ix_attempts_user_started", "user_id", text("started_at DESC")),
        Index("ix_attempts_user_exam", "user_id", "exam_id"),
        Index("ix_attempts_user_kind_status", "user_id", "kind", "status"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    kind: Mapped[AttemptKind] = mapped_column(_enum(AttemptKind, "attempt_kind"), nullable=False)
    status: Mapped[AttemptStatus] = mapped_column(
        _enum(AttemptStatus, "attempt_status"),
        default=AttemptStatus.in_progress,
        server_default=AttemptStatus.in_progress.value,
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    subtitle: Mapped[str | None] = mapped_column(String(200), nullable=True)

    exam_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("exams.id", ondelete="SET NULL"), nullable=True
    )
    section_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("sections.id", ondelete="SET NULL"), nullable=True
    )
    topic_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("topics.id", ondelete="SET NULL"), nullable=True
    )
    subtopic_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("subtopics.id", ondelete="SET NULL"), nullable=True
    )
    source_attempt_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("attempts.id", ondelete="SET NULL"), nullable=True
    )

    # Ordered list of question UUID strings snapshotted at attempt creation.
    question_ids: Mapped[list[str]] = mapped_column(
        JSONB, default=list, server_default=text("'[]'::jsonb"), nullable=False
    )
    marking_scheme: Mapped[dict] = mapped_column(
        JSONB,
        default=lambda: dict(DEFAULT_MARKING_SCHEME),
        server_default=text('\'{"correct": 1, "wrong": -0.25, "blank": 0}\'::jsonb'),
        nullable=False,
    )
    duration_sec: Mapped[int | None] = mapped_column(Integer, nullable=True)
    current_index: Mapped[int] = mapped_column(
        Integer, default=0, server_default="0", nullable=False
    )

    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    time_used_sec: Mapped[int | None] = mapped_column(Integer, nullable=True)

    score_total: Mapped[Decimal | None] = mapped_column(Numeric(7, 2), nullable=True)
    score_max: Mapped[Decimal | None] = mapped_column(Numeric(7, 2), nullable=True)
    correct_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    wrong_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    blank_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    unscored_count: Mapped[int | None] = mapped_column(Integer, nullable=True)

    answers: Mapped[list["AttemptAnswer"]] = relationship(
        back_populates="attempt", passive_deletes=True
    )


class AttemptAnswer(Base):
    """Per-question answer state and graded result for an Attempt (composite UUID PK)."""

    __tablename__ = "attempt_answers"
    __table_args__ = (Index("ix_attempt_answers_question_id", "question_id"),)

    attempt_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("attempts.id", ondelete="CASCADE"), primary_key=True
    )
    question_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("questions.id", ondelete="CASCADE"), primary_key=True
    )
    selected_options: Mapped[list[str]] = mapped_column(
        JSONB, default=list, server_default=text("'[]'::jsonb"), nullable=False
    )
    answer_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_flagged: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false", nullable=False
    )
    time_spent_sec: Mapped[int] = mapped_column(
        Integer, default=0, server_default="0", nullable=False
    )
    is_correct: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    marks_awarded: Mapped[Decimal | None] = mapped_column(Numeric(6, 2), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    attempt: Mapped[Attempt] = relationship(back_populates="answers")


class PracticeSession(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Persistent untimed practice session keyed by (user_id, scope_key)."""

    __tablename__ = "practice_sessions"
    __table_args__ = (
        UniqueConstraint("user_id", "scope_key"),
        Index("ix_practice_sessions_user_updated", "user_id", text("updated_at DESC")),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    scope_key: Mapped[str] = mapped_column(String(200), nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    question_ids: Mapped[list[str]] = mapped_column(
        JSONB, default=list, server_default=text("'[]'::jsonb"), nullable=False
    )
    current_index: Mapped[int] = mapped_column(
        Integer, default=0, server_default="0", nullable=False
    )

    entries: Mapped[list["PracticeEntry"]] = relationship(
        back_populates="session", passive_deletes=True
    )


class PracticeEntry(Base):
    """Per-question state within an untimed PracticeSession (composite UUID PK)."""

    __tablename__ = "practice_entries"
    __table_args__ = (
        Index("ix_practice_entries_question_id", "question_id"),
        Index("ix_practice_entries_checked_at", "checked_at"),
    )

    session_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("practice_sessions.id", ondelete="CASCADE"), primary_key=True
    )
    question_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("questions.id", ondelete="CASCADE"), primary_key=True
    )
    selected_options: Mapped[list[str]] = mapped_column(
        JSONB, default=list, server_default=text("'[]'::jsonb"), nullable=False
    )
    answer_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    result: Mapped[PracticeResult | None] = mapped_column(
        _enum(PracticeResult, "practice_result"), nullable=True
    )
    checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    session: Mapped[PracticeSession] = relationship(back_populates="entries")


class Bookmark(UUIDPrimaryKeyMixin, Base):
    """Polymorphic user bookmark pointing to a canonical UUID (question, topic, or key_term)."""

    __tablename__ = "bookmarks"
    __table_args__ = (
        UniqueConstraint("user_id", "item_type", "item_id"),
        Index("ix_bookmarks_user_type_created", "user_id", "item_type", text("created_at DESC")),
        Index("ix_bookmarks_user_created", "user_id", text("created_at DESC")),
        # Class-wide saved-question analytics in the admin panel.
        Index("ix_bookmarks_item_type_item_id", "item_type", "item_id"),
        Index("ix_bookmarks_item_type_created", "item_type", text("created_at DESC")),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    item_type: Mapped[BookmarkItemType] = mapped_column(
        _enum(BookmarkItemType, "bookmark_item_type"), nullable=False
    )
    item_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
