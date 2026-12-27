"""add google_sub and nullable password_hash to usuarios

Revision ID: d0e1f2a3b4c5
Revises: c9d0e1f2a3b4
Create Date: 2026-12-27 18:15:00.000000
"""
from __future__ import annotations

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision = "d0e1f2a3b4c5"
down_revision = "c9d0e1f2a3b4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column(
        "usuarios",
        "password_hash",
        existing_type=sa.String(length=255),
        nullable=True,
    )
    op.add_column("usuarios", sa.Column("google_sub", sa.String(length=255), nullable=True))
    op.create_index("ix_usuarios_google_sub", "usuarios", ["google_sub"], unique=True)


def downgrade() -> None:
    op.drop_index("ix_usuarios_google_sub", table_name="usuarios")
    op.drop_column("usuarios", "google_sub")
    op.execute("UPDATE usuarios SET password_hash = '' WHERE password_hash IS NULL")
    op.alter_column(
        "usuarios",
        "password_hash",
        existing_type=sa.String(length=255),
        nullable=False,
    )
