"""link ai_threads and question_reports to questions.id UUID FK

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-18 00:50:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0006"
down_revision: str | None = "0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # 1. ai_threads: resolve question_id (slug or UUID text) -> questions.id UUID FK
    op.add_column("ai_threads", sa.Column("question_uuid", sa.UUID(), nullable=True))
    op.execute(
        sa.text(
            """
            UPDATE ai_threads t
            SET question_uuid = q.id
            FROM questions q
            WHERE t.question_id IS NOT NULL
              AND (t.question_id = q.slug OR t.question_id = q.id::text)
            """
        )
    )
    # Preserve legacy mock-question conversations by converting unmatched threads to general.
    op.execute(
        sa.text(
            """
            UPDATE ai_threads
            SET kind = 'general'
            WHERE kind = 'question' AND question_uuid IS NULL
            """
        )
    )

    op.drop_constraint(op.f("uq_ai_threads_user_id"), "ai_threads", type_="unique")
    op.drop_column("ai_threads", "context")
    op.drop_column("ai_threads", "question_id")
    op.alter_column("ai_threads", "question_uuid", new_column_name="question_id")
    op.alter_column(
        "ai_threads",
        "chosen",
        existing_type=sa.String(length=1),
        type_=sa.String(length=120),
        existing_nullable=True,
    )
    op.create_foreign_key(
        op.f("fk_ai_threads_question_id_questions"),
        "ai_threads",
        "questions",
        ["question_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_unique_constraint(
        op.f("uq_ai_threads_user_id"), "ai_threads", ["user_id", "question_id"]
    )
    op.create_index("ix_ai_threads_question_id", "ai_threads", ["question_id"], unique=False)

    # 2. question_reports: resolve question_id -> questions.id UUID FK (NOT NULL)
    op.add_column("question_reports", sa.Column("question_uuid", sa.UUID(), nullable=True))
    op.execute(
        sa.text(
            """
            UPDATE question_reports r
            SET question_uuid = q.id
            FROM questions q
            WHERE r.question_id = q.slug OR r.question_id = q.id::text
            """
        )
    )
    op.execute(sa.text("DELETE FROM question_reports WHERE question_uuid IS NULL"))

    op.drop_index(op.f("ix_question_reports_question_id"), table_name="question_reports")
    op.drop_column("question_reports", "question_id")
    op.alter_column(
        "question_reports", "question_uuid", new_column_name="question_id", nullable=False
    )
    op.create_foreign_key(
        op.f("fk_question_reports_question_id_questions"),
        "question_reports",
        "questions",
        ["question_id"],
        ["id"],
        ondelete="CASCADE",
    )
    op.create_index(
        op.f("ix_question_reports_question_id"),
        "question_reports",
        ["question_id"],
        unique=False,
    )


def downgrade() -> None:
    # 2. Revert question_reports.question_id to VARCHAR(100)
    op.drop_index(op.f("ix_question_reports_question_id"), table_name="question_reports")
    op.drop_constraint(
        op.f("fk_question_reports_question_id_questions"),
        "question_reports",
        type_="foreignkey",
    )
    op.add_column(
        "question_reports", sa.Column("question_id_str", sa.String(length=100), nullable=True)
    )
    op.execute(sa.text("UPDATE question_reports SET question_id_str = question_id::text"))
    op.drop_column("question_reports", "question_id")
    op.alter_column(
        "question_reports", "question_id_str", new_column_name="question_id", nullable=False
    )
    op.create_index(
        op.f("ix_question_reports_question_id"),
        "question_reports",
        ["question_id"],
        unique=False,
    )

    # 1. Revert ai_threads.question_id to VARCHAR(100), restore context JSONB & chosen VARCHAR(1)
    op.drop_index("ix_ai_threads_question_id", table_name="ai_threads")
    op.drop_constraint(op.f("uq_ai_threads_user_id"), "ai_threads", type_="unique")
    op.drop_constraint(
        op.f("fk_ai_threads_question_id_questions"), "ai_threads", type_="foreignkey"
    )
    op.add_column(
        "ai_threads", sa.Column("question_id_str", sa.String(length=100), nullable=True)
    )
    op.execute(
        sa.text(
            "UPDATE ai_threads SET question_id_str = question_id::text "
            "WHERE question_id IS NOT NULL"
        )
    )
    op.drop_column("ai_threads", "question_id")
    op.alter_column("ai_threads", "question_id_str", new_column_name="question_id")
    op.add_column(
        "ai_threads",
        sa.Column("context", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    )
    op.execute(sa.text("UPDATE ai_threads SET chosen = LEFT(chosen, 1) WHERE chosen IS NOT NULL"))
    op.alter_column(
        "ai_threads",
        "chosen",
        existing_type=sa.String(length=120),
        type_=sa.String(length=1),
        existing_nullable=True,
    )
    op.create_unique_constraint(
        op.f("uq_ai_threads_user_id"), "ai_threads", ["user_id", "question_id"]
    )
