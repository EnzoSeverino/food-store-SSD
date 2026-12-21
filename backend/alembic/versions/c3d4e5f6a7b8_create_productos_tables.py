"""create productos tables

Revision ID: c3d4e5f6a7b8
Revises: b2c3d4e5f6a7
Create Date: 2026-12-21 00:00:00.000000
"""
from __future__ import annotations

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = "c3d4e5f6a7b8"
down_revision = "b2c3d4e5f6a7"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "productos",
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("id", sa.BigInteger(), nullable=False),
        sa.Column("nombre", sa.String(length=150), nullable=False),
        sa.Column("descripcion", sa.Text(), nullable=False),
        sa.Column("imagen_url", sa.String(length=500), nullable=False),
        sa.Column("precio_base", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("stock_cantidad", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("disponible", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("precio_base >= 0", name=op.f("ck_productos_precio_no_negativo")),
        sa.CheckConstraint("stock_cantidad >= 0", name=op.f("ck_productos_stock_no_negativo")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_productos")),
    )
    op.create_index(op.f("ix_productos_nombre"), "productos", ["nombre"], unique=False)
    op.create_index(op.f("ix_productos_disponible"), "productos", ["disponible"], unique=False)
    op.create_index(op.f("ix_productos_deleted_at"), "productos", ["deleted_at"], unique=False)

    op.create_table(
        "producto_categorias",
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("producto_id", sa.BigInteger(), nullable=False),
        sa.Column("categoria_id", sa.BigInteger(), nullable=False),
        sa.Column("es_principal", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.ForeignKeyConstraint(
            ["producto_id"],
            ["productos.id"],
            name=op.f("fk_producto_categorias_producto_id_productos"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["categoria_id"],
            ["categorias.id"],
            name=op.f("fk_producto_categorias_categoria_id_categorias"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("producto_id", "categoria_id", name=op.f("pk_producto_categorias")),
    )
    op.create_index(
        "uq_producto_categorias_principal",
        "producto_categorias",
        ["producto_id"],
        unique=True,
        postgresql_where=sa.text("es_principal = true"),
    )
    op.create_index(op.f("ix_producto_categorias_categoria_id"), "producto_categorias", ["categoria_id"], unique=False)

    op.create_table(
        "producto_ingredientes",
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("producto_id", sa.BigInteger(), nullable=False),
        sa.Column("ingrediente_id", sa.BigInteger(), nullable=False),
        sa.Column("es_removible", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.ForeignKeyConstraint(
            ["producto_id"],
            ["productos.id"],
            name=op.f("fk_producto_ingredientes_producto_id_productos"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["ingrediente_id"],
            ["ingredientes.id"],
            name=op.f("fk_producto_ingredientes_ingrediente_id_ingredientes"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("producto_id", "ingrediente_id", name=op.f("pk_producto_ingredientes")),
    )
    op.create_index(
        op.f("ix_producto_ingredientes_ingrediente_id"),
        "producto_ingredientes",
        ["ingrediente_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_producto_ingredientes_ingrediente_id"), table_name="producto_ingredientes")
    op.drop_table("producto_ingredientes")

    op.drop_index(op.f("ix_producto_categorias_categoria_id"), table_name="producto_categorias")
    op.drop_index("uq_producto_categorias_principal", table_name="producto_categorias")
    op.drop_table("producto_categorias")

    op.drop_index(op.f("ix_productos_deleted_at"), table_name="productos")
    op.drop_index(op.f("ix_productos_disponible"), table_name="productos")
    op.drop_index(op.f("ix_productos_nombre"), table_name="productos")
    op.drop_table("productos")
