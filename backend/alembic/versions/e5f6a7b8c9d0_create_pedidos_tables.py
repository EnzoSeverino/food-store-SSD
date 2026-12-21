"""create pedidos tables

Revision ID: e5f6a7b8c9d0
Revises: d4e5f6a7b8c9
Create Date: 2026-12-21 00:00:00.000000
"""
from __future__ import annotations

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision = "e5f6a7b8c9d0"
down_revision = "d4e5f6a7b8c9"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "pedidos",
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("id", sa.BigInteger(), nullable=False),
        sa.Column("usuario_id", sa.BigInteger(), nullable=False),
        sa.Column("estado_codigo", sa.String(length=30), nullable=False),
        sa.Column("forma_pago_codigo", sa.String(length=30), nullable=False),
        sa.Column("direccion_id", sa.BigInteger(), nullable=True),
        sa.Column("direccion_snapshot", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("notas", sa.Text(), nullable=True),
        sa.Column("costo_envio", sa.Numeric(precision=10, scale=2), server_default=sa.text("50.00"), nullable=False),
        sa.Column("total", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.CheckConstraint("costo_envio >= 0", name=op.f("ck_pedidos_costo_envio_no_negativo")),
        sa.CheckConstraint("total >= 0", name=op.f("ck_pedidos_total_no_negativo")),
        sa.ForeignKeyConstraint(
            ["usuario_id"],
            ["usuarios.id"],
            name=op.f("fk_pedidos_usuario_id_usuarios"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["estado_codigo"],
            ["estados_pedido.codigo"],
            name=op.f("fk_pedidos_estado_codigo_estados_pedido"),
        ),
        sa.ForeignKeyConstraint(
            ["forma_pago_codigo"],
            ["formas_pago.codigo"],
            name=op.f("fk_pedidos_forma_pago_codigo_formas_pago"),
        ),
        sa.ForeignKeyConstraint(
            ["direccion_id"],
            ["direcciones.id"],
            name=op.f("fk_pedidos_direccion_id_direcciones"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_pedidos")),
    )
    op.create_index(op.f("ix_pedidos_usuario_id"), "pedidos", ["usuario_id"], unique=False)
    op.create_index("ix_pedidos_estado_codigo", "pedidos", ["estado_codigo"], unique=False)
    op.create_index("ix_pedidos_created_at", "pedidos", ["created_at"], unique=False)

    op.create_table(
        "detalles_pedido",
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("id", sa.BigInteger(), nullable=False),
        sa.Column("pedido_id", sa.BigInteger(), nullable=False),
        sa.Column("producto_id", sa.BigInteger(), nullable=False),
        sa.Column("nombre_snapshot", sa.String(length=200), nullable=False),
        sa.Column("precio_snapshot", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("cantidad", sa.Integer(), nullable=False),
        sa.Column("personalizacion", postgresql.ARRAY(sa.Integer()), nullable=True),
        sa.Column("nota", sa.String(length=200), nullable=True),
        sa.CheckConstraint("precio_snapshot >= 0", name=op.f("ck_detalles_pedido_precio_snapshot_no_negativo")),
        sa.CheckConstraint("cantidad >= 1", name=op.f("ck_detalles_pedido_cantidad_minima")),
        sa.ForeignKeyConstraint(
            ["pedido_id"],
            ["pedidos.id"],
            name=op.f("fk_detalles_pedido_pedido_id_pedidos"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["producto_id"],
            ["productos.id"],
            name=op.f("fk_detalles_pedido_producto_id_productos"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_detalles_pedido")),
    )
    op.create_index(op.f("ix_detalles_pedido_pedido_id"), "detalles_pedido", ["pedido_id"], unique=False)
    op.create_index(op.f("ix_detalles_pedido_producto_id"), "detalles_pedido", ["producto_id"], unique=False)

    op.create_table(
        "historial_estados_pedido",
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("id", sa.BigInteger(), nullable=False),
        sa.Column("pedido_id", sa.BigInteger(), nullable=False),
        sa.Column("estado_desde", sa.String(length=30), nullable=True),
        sa.Column("estado_nuevo", sa.String(length=30), nullable=False),
        sa.Column("usuario_id", sa.BigInteger(), nullable=True),
        sa.Column("motivo", sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(
            ["pedido_id"],
            ["pedidos.id"],
            name=op.f("fk_historial_estados_pedido_pedido_id_pedidos"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["estado_desde"],
            ["estados_pedido.codigo"],
            name=op.f("fk_historial_estados_pedido_estado_desde_estados_pedido"),
        ),
        sa.ForeignKeyConstraint(
            ["estado_nuevo"],
            ["estados_pedido.codigo"],
            name=op.f("fk_historial_estados_pedido_estado_nuevo_estados_pedido"),
        ),
        sa.ForeignKeyConstraint(
            ["usuario_id"],
            ["usuarios.id"],
            name=op.f("fk_historial_estados_pedido_usuario_id_usuarios"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_historial_estados_pedido")),
    )
    op.create_index(
        op.f("ix_historial_estados_pedido_pedido_id"),
        "historial_estados_pedido",
        ["pedido_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_historial_estados_pedido_pedido_id"), table_name="historial_estados_pedido")
    op.drop_table("historial_estados_pedido")

    op.drop_index(op.f("ix_detalles_pedido_producto_id"), table_name="detalles_pedido")
    op.drop_index(op.f("ix_detalles_pedido_pedido_id"), table_name="detalles_pedido")
    op.drop_table("detalles_pedido")

    op.drop_index("ix_pedidos_created_at", table_name="pedidos")
    op.drop_index("ix_pedidos_estado_codigo", table_name="pedidos")
    op.drop_index(op.f("ix_pedidos_usuario_id"), table_name="pedidos")
    op.drop_table("pedidos")
