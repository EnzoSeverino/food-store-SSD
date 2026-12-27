"""update formas_pago: add TARJETA and disable TRANSFERENCIA

Revision ID: e1f2a3b4c5d6
Revises: d0e1f2a3b4c5
Create Date: 2026-12-27 18:45:00.000000
"""
from __future__ import annotations

from alembic import op

# revision identifiers, used by Alembic.
revision = "e1f2a3b4c5d6"
down_revision = "d0e1f2a3b4c5"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        INSERT INTO formas_pago (codigo, descripcion, habilitado)
        VALUES ('TARJETA', 'Tarjeta de crédito / débito', true)
        ON CONFLICT (codigo) DO UPDATE
        SET descripcion = EXCLUDED.descripcion, habilitado = true
        """
    )
    op.execute(
        """
        UPDATE formas_pago
        SET habilitado = false
        WHERE codigo = 'TRANSFERENCIA'
        """
    )


def downgrade() -> None:
    op.execute(
        """
        UPDATE formas_pago
        SET habilitado = true
        WHERE codigo = 'TRANSFERENCIA'
        """
    )
    op.execute(
        """
        DELETE FROM formas_pago
        WHERE codigo = 'TARJETA'
          AND NOT EXISTS (SELECT 1 FROM pedidos WHERE forma_pago_codigo = 'TARJETA')
        """
    )
