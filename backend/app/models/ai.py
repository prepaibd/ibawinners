import uuid
from datetime import date, datetime

from sqlalchemy import (
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, UUIDPrimaryKeyMixin


class AiUsage(Base):
    """Per-user, per-UTC-day Ask AI counters."""

    __tablename__ = "ai_usage"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    day: Mapped[date] = mapped_column(Date, primary_key=True)
    # Typed follow-up messages (the limited resource shown to the user).
    messages: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # Fresh (uncached) generations of any kind; a hidden abuse cap.
    generations: Mapped[int] = mapped_column(Integer, default=0, server_default="0")


class AiCache(Base):
    """Starter-chip answers, shared by every student who asks the same thing."""

    __tablename__ = "ai_cache"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)  # sha256 hex
    reply: Mapped[str] = mapped_column(Text)
    model: Mapped[str] = mapped_column(String(100))
    hits: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class QuestionReport(UUIDPrimaryKeyMixin, Base):
    """A student flagging a wrong answer key, typo or unclear solution."""

    __tablename__ = "question_reports"
    __table_args__ = (
        Index("ix_question_reports_status_created", "status", text("created_at DESC")),
    )

    user_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    question_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("questions.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    reason: Mapped[str] = mapped_column(String(32))
    note: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Admin triage: "open" | "resolved"
    status: Mapped[str] = mapped_column(String(16), default="open", server_default="open")
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    resolved_by_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )
    admin_note: Mapped[str | None] = mapped_column(String(300))


class AiThread(UUIDPrimaryKeyMixin, Base):
    """One tutor conversation. `question` threads are one per (user, question); `general`
    threads are free-form IBA-prep chats."""

    __tablename__ = "ai_threads"
    __table_args__ = (
        # NULL question_id (general threads) never collides, so this only binds question threads.
        UniqueConstraint("user_id", "question_id"),
        Index("ix_ai_threads_user_updated", "user_id", "updated_at"),
        Index("ix_ai_threads_question_id", "question_id"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE")
    )
    kind: Mapped[str] = mapped_column(String(16))  # "question" | "general"
    question_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("questions.id", ondelete="SET NULL"), nullable=True
    )
    title: Mapped[str] = mapped_column(String(200))
    chosen: Mapped[str | None] = mapped_column(String(120), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class AiMessage(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "ai_messages"
    __table_args__ = (Index("ix_ai_messages_thread_created", "thread_id", "created_at"),)

    thread_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("ai_threads.id", ondelete="CASCADE")
    )
    role: Mapped[str] = mapped_column(String(8))  # "user" | "model"
    text: Mapped[str] = mapped_column(Text)
    chip: Mapped[str | None] = mapped_column(String(32))
    # Set in Python (not now()) so a user turn and its reply, saved together, keep their order.
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
