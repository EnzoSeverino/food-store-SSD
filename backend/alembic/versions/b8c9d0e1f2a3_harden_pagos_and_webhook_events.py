"""harden pagos and create webhook_events table

Revision ID: b8c9d0e1f2a3
Revises: a7b8c9d0e1f2
Create Date: 2026-12-24 18:45:00.000000
"""
from __future__ import annotations

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision = "b8c9d0e1f2a3"
down_revision = "a7b8c9d0e1f2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "webhook_events",
        sa.Column("id", sa.BigInteger(), nullable=False),
        sa.Column("provider", sa.String(length=30), server_default=sa.text("'mercadopago'"), nullable=False),
        sa.Column("resource_id", sa.String(length=128), nullable=False),
        sa.Column("notification_type", sa.String(length=50), nullable=True),
        sa.Column("x_request_id", sa.String(length=128), nullable=True),
        sa.Column("payload", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("status", sa.String(length=20), server_default=sa.text("'pending'"), nullable=False),
        sa.Column("attempts", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.Column("received_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("processed_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "status IN ('pending','processing','processed','failed','ignored')",
            name=op.f("ck_webhook_events_status_valido"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_webhook_events")),
    )
    op.create_index("ix_webhook_events_resource_id", "webhook_events", ["resource_id"], unique=False)
    op.create_index(
        "ix_webhook_events_status_received_at",
        "webhook_events",
        ["status", "received_at"],
        unique=False,
    )

    op.add_column(
        "pagos",
        sa.Column("requiere_reembolso", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )
    op.add_column(
        "pagos",
        sa.Column("incidencia_motivo", sa.String(length=255), nullable=True),
    )
    op.create_index(
        "uq_pagos_pedido_aprobado",
        "pagos",
        ["pedido_id"],
        unique=True,
        postgresql_where=sa.text("mp_status = 'approved'"),
    )


def downgrade() -> None:
    op.drop_index("uq_pagos_pedido_aprobado", table_name="pagos")
    op.drop_column("pagos", "incidencia_motivo")
    op.drop_column("pagos", "requiere_reembolso")
    op.drop_index("ix_webhook_events_status_received_at", table_name="webhook_events")
    op.drop_index("ix_webhook_events_resource_id", table_name="webhook_events")
    op.drop_table("webhook_events")
