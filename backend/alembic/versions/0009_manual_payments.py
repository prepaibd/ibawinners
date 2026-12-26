"""add manual bKash/Nagad payment_requests table

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-26 18:50:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0009"
down_revision: str | None = "0008"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    billing_plan = postgresql.ENUM("quarterly", "halfyear", name="billing_plan", create_type=False)
    payment_method = postgresql.ENUM("bkash", "nagad", name="payment_method", create_type=False)
    payment_status = postgresql.ENUM(
        "pending", "approved", "rejected", name="payment_status", create_type=False
    )
    billing_plan.create(op.get_bind(), checkfirst=True)
    payment_method.create(op.get_bind(), checkfirst=True)
    payment_status.create(op.get_bind(), checkfirst=True)

    op.create_table(
        "payment_requests",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("plan", billing_plan, nullable=False),
        sa.Column("method", payment_method, nullable=False),
        sa.Column("expected_amount_bdt", sa.Integer(), nullable=False),
        sa.Column("amount_bdt", sa.Integer(), nullable=False),
        sa.Column("sender_phone", sa.String(length=20), nullable=False),
        sa.Column("transaction_id", sa.String(length=64), nullable=False),
        sa.Column("status", payment_status, server_default="pending", nullable=False),
        sa.Column(
            "reviewed_by_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("review_note", sa.String(length=300), nullable=True),
        sa.Column("granted_until", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )

    op.create_index(
        "ix_payment_requests_user_created",
        "payment_requests",
        ["user_id", sa.text("created_at DESC")],
    )
    op.create_index(
        "ix_payment_requests_status_created",
        "payment_requests",
        ["status", sa.text("created_at DESC")],
    )
    op.create_index(
        "uq_payment_requests_active_trx",
        "payment_requests",
        [sa.text("upper(transaction_id)")],
        unique=True,
        postgresql_where=sa.text("status IN ('pending', 'approved')"),
    )


def downgrade() -> None:
    op.drop_index("uq_payment_requests_active_trx", table_name="payment_requests")
    op.drop_index("ix_payment_requests_status_created", table_name="payment_requests")
    op.drop_index("ix_payment_requests_user_created", table_name="payment_requests")
    op.drop_table("payment_requests")
    op.execute(sa.text("DROP TYPE IF EXISTS payment_status"))
    op.execute(sa.text("DROP TYPE IF EXISTS payment_method"))
    op.execute(sa.text("DROP TYPE IF EXISTS billing_plan"))
