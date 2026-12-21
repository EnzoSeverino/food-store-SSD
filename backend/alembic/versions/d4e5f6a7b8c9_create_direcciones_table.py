"""create direcciones table

Revision ID: d4e5f6a7b8c9
Revises: c3d4e5f6a7b8
Create Date: 2026-12-21 00:00:00.000000
"""
from __future__ import annotations

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "d4e5f6a7b8c9"
down_revision = "c3d4e5f6a7b8"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "direcciones",
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("id", sa.BigInteger(), nullable=False),
        sa.Column("usuario_id", sa.BigInteger(), nullable=False),
        sa.Column("calle", sa.String(length=200), nullable=False),
        sa.Column("numero", sa.String(length=20), nullable=False),
        sa.Column("piso_departamento", sa.String(length=50), nullable=True),
        sa.Column("ciudad", sa.String(length=100), nullable=False),
        sa.Column("codigo_postal", sa.String(length=20), nullable=False),
        sa.Column("es_principal", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.ForeignKeyConstraint(
            ["usuario_id"],
            ["usuarios.id"],
            name=op.f("fk_direcciones_usuario_id_usuarios"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_direcciones")),
    )
    op.create_index(op.f("ix_direcciones_usuario_id"), "direcciones", ["usuario_id"], unique=False)
    op.create_index(
        "uq_direcciones_principal_por_usuario",
        "direcciones",
        ["usuario_id"],
        unique=True,
        postgresql_where=sa.text("es_principal = true"),
    )


def downgrade() -> None:
    op.drop_index("uq_direcciones_principal_por_usuario", table_name="direcciones")
    op.drop_index(op.f("ix_direcciones_usuario_id"), table_name="direcciones")
    op.drop_table("direcciones")
