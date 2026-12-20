"""repair practice sessions whose question list was never synced

Until PUT was allowed through CORS, sessions created by POST /practice/check kept a one-element
`question_ids`, so the dashboard showed counts like "3/1 done". Exam-scoped sessions get the full
paper (in paper order); every other session gets its answered questions appended.

Revision ID: 0007
Revises: 0006
Create Date: 2026-12-20 00:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0007"
down_revision: str | None = "0006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # 1. exam/{slug} sessions -> every question of that paper, in paper order.
    op.execute(
        sa.text(
            """
            UPDATE practice_sessions ps
            SET question_ids = sub.ids
            FROM (
                SELECT ps2.id AS session_id,
                       jsonb_agg(q.id::text ORDER BY q."order") AS ids
                FROM practice_sessions ps2
                JOIN exams e ON e.slug = substring(ps2.scope_key FROM 6)
                JOIN questions q ON q.exam_id = e.id
                WHERE ps2.scope_key LIKE 'exam/%'
                GROUP BY ps2.id
            ) sub
            WHERE ps.id = sub.session_id
              AND jsonb_array_length(ps.question_ids) < jsonb_array_length(sub.ids)
            """
        )
    )
    # 2. Any other session: append answered questions missing from its list.
    op.execute(
        sa.text(
            """
            UPDATE practice_sessions ps
            SET question_ids = ps.question_ids || missing.ids
            FROM (
                SELECT pe.session_id, jsonb_agg(pe.question_id::text) AS ids
                FROM practice_entries pe
                JOIN practice_sessions s ON s.id = pe.session_id
                WHERE NOT (s.question_ids ? pe.question_id::text)
                GROUP BY pe.session_id
            ) missing
            WHERE ps.id = missing.session_id
            """
        )
    )


def downgrade() -> None:
    # Data repair only; nothing to undo.
    pass
