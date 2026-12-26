"""v2 schema hardening: indexes, pg_trgm GIN, password_hash 255, ARRAY(BigInteger)

Revision ID: c9d0e1f2a3b4
Revises: b8c9d0e1f2a3
Create Date: 2026-12-26 14:55:00.000000
"""
from __future__ import annotations

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

# revision identifiers, used by Alembic.
revision = "c9d0e1f2a3b4"
down_revision = "b8c9d0e1f2a3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm")

    op.alter_column(
        "usuarios",
        "password_hash",
        existing_type=sa.String(length=60),
        type_=sa.String(length=255),
        existing_nullable=False,
    )
    op.alter_column(
        "detalles_pedido",
        "personalizacion",
        existing_type=postgresql.ARRAY(sa.Integer()),
        type_=postgresql.ARRAY(sa.BigInteger()),
        existing_nullable=True,
    )

    op.create_index("ix_usuarios_created_at", "usuarios", ["created_at"], unique=False)
    op.create_index("ix_usuarios_deleted_at", "usuarios", ["deleted_at"], unique=False)
    op.create_index(
        "ix_usuarios_nombre_trgm",
        "usuarios",
        ["nombre"],
        unique=False,
        postgresql_using="gin",
        postgresql_ops={"nombre": "gin_trgm_ops"},
    )
    op.create_index(
        "ix_usuarios_apellido_trgm",
        "usuarios",
        ["apellido"],
        unique=False,
        postgresql_using="gin",
        postgresql_ops={"apellido": "gin_trgm_ops"},
    )
    op.create_index(
        "ix_usuarios_email_trgm",
        "usuarios",
        ["email"],
        unique=False,
        postgresql_using="gin",
        postgresql_ops={"email": "gin_trgm_ops"},
    )
    op.create_index("ix_usuarios_roles_rol_codigo", "usuarios_roles", ["rol_codigo"], unique=False)
    op.create_index(
        "ix_usuarios_roles_asignado_por_id",
        "usuarios_roles",
        ["asignado_por_id"],
        unique=False,
    )
    op.create_index(
        "ix_refresh_tokens_usuario_revoked_at",
        "refresh_tokens",
        ["usuario_id", "revoked_at"],
        unique=False,
    )
    op.create_index("ix_refresh_tokens_expires_at", "refresh_tokens", ["expires_at"], unique=False)
    op.create_index(
        "ix_productos_nombre_trgm",
        "productos",
        ["nombre"],
        unique=False,
        postgresql_using="gin",
        postgresql_ops={"nombre": "gin_trgm_ops"},
    )
    op.create_index("ix_pedidos_direccion_id", "pedidos", ["direccion_id"], unique=False)
    op.create_index(
        "ix_pedidos_usuario_created_at",
        "pedidos",
        ["usuario_id", sa.text("created_at DESC")],
        unique=False,
    )
    op.create_index(
        "ix_pedidos_estado_created_at",
        "pedidos",
        ["estado_codigo", "created_at"],
        unique=False,
    )
    op.create_index(
        "ix_historial_estados_pedido_usuario_id",
        "historial_estados_pedido",
        ["usuario_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_historial_estados_pedido_usuario_id", table_name="historial_estados_pedido")
    op.drop_index("ix_pedidos_estado_created_at", table_name="pedidos")
    op.drop_index("ix_pedidos_usuario_created_at", table_name="pedidos")
    op.drop_index("ix_pedidos_direccion_id", table_name="pedidos")
    op.drop_index("ix_productos_nombre_trgm", table_name="productos")
    op.drop_index("ix_refresh_tokens_expires_at", table_name="refresh_tokens")
    op.drop_index("ix_refresh_tokens_usuario_revoked_at", table_name="refresh_tokens")
    op.drop_index("ix_usuarios_roles_asignado_por_id", table_name="usuarios_roles")
    op.drop_index("ix_usuarios_roles_rol_codigo", table_name="usuarios_roles")
    op.drop_index("ix_usuarios_email_trgm", table_name="usuarios")
    op.drop_index("ix_usuarios_apellido_trgm", table_name="usuarios")
    op.drop_index("ix_usuarios_nombre_trgm", table_name="usuarios")
    op.drop_index("ix_usuarios_deleted_at", table_name="usuarios")
    op.drop_index("ix_usuarios_created_at", table_name="usuarios")

    op.alter_column(
        "detalles_pedido",
        "personalizacion",
        existing_type=postgresql.ARRAY(sa.BigInteger()),
        type_=postgresql.ARRAY(sa.Integer()),
        existing_nullable=True,
    )
    op.alter_column(
        "usuarios",
        "password_hash",
        existing_type=sa.String(length=255),
        type_=sa.String(length=60),
        existing_nullable=False,
    )
