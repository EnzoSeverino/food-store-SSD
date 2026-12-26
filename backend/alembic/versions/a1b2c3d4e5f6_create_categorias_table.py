"""create categorias table

Revision ID: a1b2c3d4e5f6
Revises: 2d35ff30917f
Create Date: 2026-12-14 18:20:00.000000
"""
from __future__ import annotations

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision = "a1b2c3d4e5f6"
down_revision = "2d35ff30917f"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "categorias",
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("id", sa.BigInteger(), nullable=False),
        sa.Column("nombre", sa.String(length=100), nullable=False),
        sa.Column("padre_id", sa.BigInteger(), nullable=True),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("id <> padre_id", name=op.f("ck_categorias_categoria_no_self_parent")),
        sa.ForeignKeyConstraint(
            ["padre_id"],
            ["categorias.id"],
            name=op.f("fk_categorias_padre_id_categorias"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_categorias")),
    )
    op.create_index(op.f("ix_categorias_padre_id"), "categorias", ["padre_id"], unique=False)
    # Same-level name uniqueness for active rows (including root siblings where padre_id IS NULL).
    op.create_index(
        "uq_categorias_nombre_padre_activa",
        "categorias",
        [sa.text("lower(nombre)"), sa.text("coalesce(padre_id, 0)")],
        unique=True,
        postgresql_where=sa.text("deleted_at IS NULL"),
    )


def downgrade() -> None:
    op.drop_index("uq_categorias_nombre_padre_activa", table_name="categorias")
    op.drop_index(op.f("ix_categorias_padre_id"), table_name="categorias")
    op.drop_table("categorias")
