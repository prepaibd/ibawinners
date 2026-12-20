"""practice attempts and bookmarks

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-18 00:15:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0005"
down_revision: str | None = "0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

ATTEMPT_KIND_ENUM = postgresql.ENUM(
    "exam",
    "section",
    "topic",
    "subtopic",
    "custom",
    "mistake_retry",
    name="attempt_kind",
    create_type=False,
)
ATTEMPT_STATUS_ENUM = postgresql.ENUM(
    "in_progress",
    "submitted",
    "abandoned",
    name="attempt_status",
    create_type=False,
)
PRACTICE_RESULT_ENUM = postgresql.ENUM(
    "correct",
    "wrong",
    "revealed",
    "done",
    name="practice_result",
    create_type=False,
)
BOOKMARK_ITEM_TYPE_ENUM = postgresql.ENUM(
    "question",
    "topic",
    "key_term",
    name="bookmark_item_type",
    create_type=False,
)

NEW_ENUMS = (
    ATTEMPT_KIND_ENUM,
    ATTEMPT_STATUS_ENUM,
    PRACTICE_RESULT_ENUM,
    BOOKMARK_ITEM_TYPE_ENUM,
)


def upgrade() -> None:
    bind = op.get_bind()
    for pg_enum in NEW_ENUMS:
        pg_enum.create(bind, checkfirst=True)

    op.create_table(
        "attempts",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("kind", ATTEMPT_KIND_ENUM, nullable=False),
        sa.Column("status", ATTEMPT_STATUS_ENUM, server_default="in_progress", nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("subtitle", sa.String(length=200), nullable=True),
        sa.Column("exam_id", sa.UUID(), nullable=True),
        sa.Column("section_id", sa.UUID(), nullable=True),
        sa.Column("topic_id", sa.UUID(), nullable=True),
        sa.Column("subtopic_id", sa.UUID(), nullable=True),
        sa.Column("source_attempt_id", sa.UUID(), nullable=True),
        sa.Column(
            "question_ids",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
        sa.Column(
            "marking_scheme",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text('\'{"correct": 1, "wrong": -0.25, "blank": 0}\'::jsonb'),
            nullable=False,
        ),
        sa.Column("duration_sec", sa.Integer(), nullable=True),
        sa.Column("current_index", sa.Integer(), server_default="0", nullable=False),
        sa.Column(
            "started_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("time_used_sec", sa.Integer(), nullable=True),
        sa.Column("score_total", sa.Numeric(precision=7, scale=2), nullable=True),
        sa.Column("score_max", sa.Numeric(precision=7, scale=2), nullable=True),
        sa.Column("correct_count", sa.Integer(), nullable=True),
        sa.Column("wrong_count", sa.Integer(), nullable=True),
        sa.Column("blank_count", sa.Integer(), nullable=True),
        sa.Column("unscored_count", sa.Integer(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_attempts_user_id_users"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["exam_id"], ["exams.id"], name=op.f("fk_attempts_exam_id_exams"), ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["section_id"],
            ["sections.id"],
            name=op.f("fk_attempts_section_id_sections"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["topic_id"],
            ["topics.id"],
            name=op.f("fk_attempts_topic_id_topics"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["subtopic_id"],
            ["subtopics.id"],
            name=op.f("fk_attempts_subtopic_id_subtopics"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["source_attempt_id"],
            ["attempts.id"],
            name=op.f("fk_attempts_source_attempt_id_attempts"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_attempts")),
    )
    op.create_index(
        "ix_attempts_user_status_started",
        "attempts",
        ["user_id", "status", sa.text("started_at DESC")],
        unique=False,
    )
    op.create_index(
        "ix_attempts_user_started",
        "attempts",
        ["user_id", sa.text("started_at DESC")],
        unique=False,
    )
    op.create_index("ix_attempts_user_exam", "attempts", ["user_id", "exam_id"], unique=False)
    op.create_index(
        "ix_attempts_user_kind_status", "attempts", ["user_id", "kind", "status"], unique=False
    )

    op.create_table(
        "attempt_answers",
        sa.Column("attempt_id", sa.UUID(), nullable=False),
        sa.Column("question_id", sa.UUID(), nullable=False),
        sa.Column(
            "selected_options",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
        sa.Column("answer_text", sa.Text(), nullable=True),
        sa.Column("is_flagged", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("time_spent_sec", sa.Integer(), server_default="0", nullable=False),
        sa.Column("is_correct", sa.Boolean(), nullable=True),
        sa.Column("marks_awarded", sa.Numeric(precision=6, scale=2), nullable=True),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["attempt_id"],
            ["attempts.id"],
            name=op.f("fk_attempt_answers_attempt_id_attempts"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["question_id"],
            ["questions.id"],
            name=op.f("fk_attempt_answers_question_id_questions"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("attempt_id", "question_id", name=op.f("pk_attempt_answers")),
    )
    op.create_index(
        "ix_attempt_answers_question_id", "attempt_answers", ["question_id"], unique=False
    )

    op.create_table(
        "practice_sessions",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("scope_key", sa.String(length=200), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column(
            "question_ids",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
        sa.Column("current_index", sa.Integer(), server_default="0", nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_practice_sessions_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_practice_sessions")),
        sa.UniqueConstraint("user_id", "scope_key", name=op.f("uq_practice_sessions_user_id")),
    )
    op.create_index(
        "ix_practice_sessions_user_updated",
        "practice_sessions",
        ["user_id", sa.text("updated_at DESC")],
        unique=False,
    )

    op.create_table(
        "practice_entries",
        sa.Column("session_id", sa.UUID(), nullable=False),
        sa.Column("question_id", sa.UUID(), nullable=False),
        sa.Column(
            "selected_options",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
        sa.Column("answer_text", sa.Text(), nullable=True),
        sa.Column("result", PRACTICE_RESULT_ENUM, nullable=True),
        sa.Column("checked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["session_id"],
            ["practice_sessions.id"],
            name=op.f("fk_practice_entries_session_id_practice_sessions"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["question_id"],
            ["questions.id"],
            name=op.f("fk_practice_entries_question_id_questions"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("session_id", "question_id", name=op.f("pk_practice_entries")),
    )
    op.create_index(
        "ix_practice_entries_question_id", "practice_entries", ["question_id"], unique=False
    )
    op.create_index(
        "ix_practice_entries_checked_at", "practice_entries", ["checked_at"], unique=False
    )

    op.create_table(
        "bookmarks",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("item_type", BOOKMARK_ITEM_TYPE_ENUM, nullable=False),
        sa.Column("item_id", sa.UUID(), nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_bookmarks_user_id_users"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_bookmarks")),
        sa.UniqueConstraint("user_id", "item_type", "item_id", name=op.f("uq_bookmarks_user_id")),
    )
    op.create_index(
        "ix_bookmarks_user_type_created",
        "bookmarks",
        ["user_id", "item_type", sa.text("created_at DESC")],
        unique=False,
    )
    op.create_index(
        "ix_bookmarks_user_created",
        "bookmarks",
        ["user_id", sa.text("created_at DESC")],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_bookmarks_user_created", table_name="bookmarks")
    op.drop_index("ix_bookmarks_user_type_created", table_name="bookmarks")
    op.drop_table("bookmarks")

    op.drop_index("ix_practice_entries_checked_at", table_name="practice_entries")
    op.drop_index("ix_practice_entries_question_id", table_name="practice_entries")
    op.drop_table("practice_entries")

    op.drop_index("ix_practice_sessions_user_updated", table_name="practice_sessions")
    op.drop_table("practice_sessions")

    op.drop_index("ix_attempt_answers_question_id", table_name="attempt_answers")
    op.drop_table("attempt_answers")

    op.drop_index("ix_attempts_user_kind_status", table_name="attempts")
    op.drop_index("ix_attempts_user_exam", table_name="attempts")
    op.drop_index("ix_attempts_user_started", table_name="attempts")
    op.drop_index("ix_attempts_user_status_started", table_name="attempts")
    op.drop_table("attempts")

    for enum_name in (
        "bookmark_item_type",
        "practice_result",
        "attempt_status",
        "attempt_kind",
    ):
        op.execute(f"DROP TYPE IF EXISTS {enum_name}")
