"""create pagos table

Revision ID: f6a7b8c9d0e1
Revises: e5f6a7b8c9d0
Create Date: 2026-12-21 00:00:00.000000
"""
from __future__ import annotations

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision = "f6a7b8c9d0e1"
down_revision = "e5f6a7b8c9d0"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "pagos",
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("id", sa.BigInteger(), nullable=False),
        sa.Column("pedido_id", sa.BigInteger(), nullable=False),
        sa.Column("mp_payment_id", sa.String(length=64), nullable=True),
        sa.Column("mp_status", sa.String(length=30), server_default=sa.text("'pending'"), nullable=False),
        sa.Column("mp_status_detail", sa.String(length=255), nullable=True),
        sa.Column("external_reference", sa.String(length=100), nullable=False),
        sa.Column("monto", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("idempotency_key", sa.String(length=100), nullable=False),
        sa.CheckConstraint(
            "mp_status IN ('pending','in_process','approved','rejected','cancelled')",
            name=op.f("ck_pagos_mp_status_valido"),
        ),
        sa.CheckConstraint("monto >= 0", name=op.f("ck_pagos_monto_no_negativo")),
        sa.ForeignKeyConstraint(
            ["pedido_id"],
            ["pedidos.id"],
            name=op.f("fk_pagos_pedido_id_pedidos"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_pagos")),
        sa.UniqueConstraint("mp_payment_id", name=op.f("uq_pagos_mp_payment_id")),
        sa.UniqueConstraint("idempotency_key", name=op.f("uq_pagos_idempotency_key")),
    )
    op.create_index("ix_pagos_pedido_id", "pagos", ["pedido_id"], unique=False)
    op.create_index("ix_pagos_external_reference", "pagos", ["external_reference"], unique=False)
    op.create_index(
        "uq_pagos_pedido_intento_activo",
        "pagos",
        ["pedido_id"],
        unique=True,
        postgresql_where=sa.text("mp_status IN ('pending','in_process')"),
    )


def downgrade() -> None:
    op.drop_index("uq_pagos_pedido_intento_activo", table_name="pagos")
    op.drop_index("ix_pagos_external_reference", table_name="pagos")
    op.drop_index("ix_pagos_pedido_id", table_name="pagos")
    op.drop_table("pagos")
