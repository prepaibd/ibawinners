"""add admin saved-question indexes and question_reports triage columns

Revision ID: 0010
Revises: 0009
Create Date: 2026-12-26 21:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0010"
down_revision: str | None = "0009"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_index("ix_bookmarks_item_type_item_id", "bookmarks", ["item_type", "item_id"])
    op.create_index(
        "ix_bookmarks_item_type_created", "bookmarks", ["item_type", sa.text("created_at DESC")]
    )

    op.add_column(
        "question_reports",
        sa.Column("status", sa.String(length=16), server_default="open", nullable=False),
    )
    op.add_column(
        "question_reports", sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column(
        "question_reports",
        sa.Column(
            "resolved_by_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.add_column(
        "question_reports", sa.Column("admin_note", sa.String(length=300), nullable=True)
    )
    op.create_index(
        "ix_question_reports_status_created",
        "question_reports",
        ["status", sa.text("created_at DESC")],
    )


def downgrade() -> None:
    op.drop_index("ix_question_reports_status_created", table_name="question_reports")
    op.drop_column("question_reports", "admin_note")
    op.drop_column("question_reports", "resolved_by_id")
    op.drop_column("question_reports", "resolved_at")
    op.drop_column("question_reports", "status")
    op.drop_index("ix_bookmarks_item_type_created", table_name="bookmarks")
    op.drop_index("ix_bookmarks_item_type_item_id", table_name="bookmarks")
