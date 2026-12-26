"""apply initial exam access tiers and 120-minute full-exam duration defaults

For both BBA and MBA:
- Papers from 2014 and earlier plus the latest 2 distinct years per program are `free`.
- Intermediate years (2015–2016 BBA, 2015–2023 MBA) are `premium`.
- Papers that include a descriptive writing section use 120 minutes (90 min MCQ + 30 min Writing);
  MCQ-only papers stay at 90 minutes.

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-24 18:35:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0008"
down_revision: str | None = "0007"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # 1. Apply initial free/premium split to any already-ingested exams.
    op.execute(
        sa.text(
            """
            WITH latest_years AS (
                SELECT program, year
                FROM (
                    SELECT DISTINCT program, year,
                           DENSE_RANK() OVER (PARTITION BY program ORDER BY year DESC) AS rnk
                    FROM exams
                    WHERE year IS NOT NULL
                ) ranked
                WHERE rnk <= 2
            )
            UPDATE exams e
            SET access = CASE
                WHEN e.year IS NULL
                     OR e.year <= 2014
                     OR EXISTS (
                         SELECT 1
                         FROM latest_years ly
                         WHERE ly.program = e.program AND ly.year = e.year
                     )
                THEN 'free'::access_tier
                ELSE 'premium'::access_tier
            END
            """
        )
    )

    # 2. Set duration_min = 120 (90 min MCQ + 30 min Writing) on papers with a writing section.
    op.execute(
        sa.text(
            """
            UPDATE exams e
            SET duration_min = 120
            WHERE e.duration_min = 90
              AND EXISTS (
                  SELECT 1
                  FROM sections s
                  JOIN subjects subj ON subj.id = s.subject_id
                  WHERE s.exam_id = e.id AND subj.slug = 'writing'
              )
            """
        )
    )


def downgrade() -> None:
    op.execute(sa.text("UPDATE exams SET access = 'free'::access_tier"))
    op.execute(sa.text("UPDATE exams SET duration_min = 90 WHERE duration_min = 120"))
