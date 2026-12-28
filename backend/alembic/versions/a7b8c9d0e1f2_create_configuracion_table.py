"""create configuracion table

Revision ID: a7b8c9d0e1f2
Revises: f6a7b8c9d0e1
Create Date: 2026-12-24 00:00:00.000000
"""
from __future__ import annotations

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision = "a7b8c9d0e1f2"
down_revision = "f6a7b8c9d0e1"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "configuracion",
        sa.Column("clave", sa.String(length=50), nullable=False),
        sa.Column("valor", sa.String(length=255), nullable=False),
        sa.Column("actualizado_por_id", sa.BigInteger(), nullable=True),
        sa.Column("actualizado_en", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(
            ["actualizado_por_id"],
            ["usuarios.id"],
            name=op.f("fk_configuracion_actualizado_por_id_usuarios"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("clave", name=op.f("pk_configuracion")),
    )


def downgrade() -> None:
    op.drop_table("configuracion")
