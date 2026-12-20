import uuid

from sqlalchemy import Boolean, ForeignKey, Index, Integer, SmallInteger, String, text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, UUIDPrimaryKeyMixin


class Subject(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "subjects"

    slug: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    order: Mapped[int] = mapped_column("order", SmallInteger, nullable=False)
    taxonomy_version: Mapped[str] = mapped_column(String(32), nullable=False)
    question_formats: Mapped[list[str]] = mapped_column(
        JSONB, default=list, server_default=text("'[]'::jsonb"), nullable=False
    )
    question_count: Mapped[int] = mapped_column(
        Integer, default=0, server_default="0", nullable=False
    )

    modules: Mapped[list["Module"]] = relationship(
        back_populates="subject", order_by="Module.order"
    )


class Module(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "modules"
    __table_args__ = (Index("ix_modules_subject_order", "subject_id", "order"),)

    slug: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    subject_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("subjects.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    order: Mapped[int] = mapped_column("order", SmallInteger, nullable=False)
    study_only: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false", nullable=False
    )
    program_focus: Mapped[str] = mapped_column(
        String(32), default="all", server_default="all", nullable=False
    )
    era: Mapped[str | None] = mapped_column(String(32), nullable=True)
    ui_collapsed: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false", nullable=False
    )
    question_count: Mapped[int] = mapped_column(
        Integer, default=0, server_default="0", nullable=False
    )

    subject: Mapped[Subject] = relationship(back_populates="modules")
    topics: Mapped[list["Topic"]] = relationship(back_populates="module", order_by="Topic.order")


class Topic(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "topics"
    __table_args__ = (
        Index("ix_topics_subject_id", "subject_id"),
        Index("ix_topics_module_order", "module_id", "order"),
    )

    slug: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    subject_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("subjects.id", ondelete="CASCADE"), nullable=False
    )
    module_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("modules.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    order: Mapped[int] = mapped_column("order", SmallInteger, nullable=False)
    study_only: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default="false", nullable=False
    )
    question_count: Mapped[int] = mapped_column(
        Integer, default=0, server_default="0", nullable=False
    )
    secondary_count: Mapped[int] = mapped_column(
        Integer, default=0, server_default="0", nullable=False
    )

    module: Mapped[Module] = relationship(back_populates="topics")
    subtopics: Mapped[list["Subtopic"]] = relationship(
        back_populates="topic", order_by="Subtopic.order"
    )


class Subtopic(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "subtopics"
    __table_args__ = (
        Index("ix_subtopics_subject_id", "subject_id"),
        Index("ix_subtopics_module_id", "module_id"),
        Index("ix_subtopics_topic_order", "topic_id", "order"),
    )

    slug: Mapped[str] = mapped_column(String(120), unique=True, nullable=False)
    subject_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("subjects.id", ondelete="CASCADE"), nullable=False
    )
    module_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("modules.id", ondelete="CASCADE"), nullable=False
    )
    topic_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("topics.id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    order: Mapped[int] = mapped_column("order", SmallInteger, nullable=False)
    question_count: Mapped[int] = mapped_column(
        Integer, default=0, server_default="0", nullable=False
    )

    topic: Mapped[Topic] = relationship(back_populates="subtopics")
