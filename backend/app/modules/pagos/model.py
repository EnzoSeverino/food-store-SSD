from __future__ import annotations

from decimal import Decimal
from typing import Optional

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Column,
    ForeignKey,
    Index,
    Numeric,
    String,
    Text,
    text,
)
from sqlmodel import Field, SQLModel

from app.modules.usuarios.model import TimestampMixin

MP_STATUSES = ("pending", "in_process", "approved", "rejected", "cancelled")
ACTIVE_MP_STATUSES = ("pending", "in_process")
TERMINAL_MP_STATUSES = ("approved", "rejected", "cancelled")


class FormaPago(SQLModel, table=True):
    __tablename__ = "formas_pago"

    codigo: str = Field(sa_column=Column(String(30), primary_key=True))
    descripcion: str = Field(sa_column=Column(Text, nullable=False))
    habilitado: bool = Field(default=True, sa_column=Column(Boolean, nullable=False, server_default=text("true")))


class Pago(TimestampMixin, table=True):
    __tablename__ = "pagos"
    __table_args__ = (
        CheckConstraint(
            "mp_status IN ('pending','in_process','approved','rejected','cancelled')",
            name="mp_status_valido",
        ),
        CheckConstraint("monto >= 0", name="monto_no_negativo"),
        Index("ix_pagos_pedido_id", "pedido_id"),
        Index("ix_pagos_external_reference", "external_reference"),
        Index(
            "uq_pagos_pedido_intento_activo",
            "pedido_id",
            unique=True,
            postgresql_where=text("mp_status IN ('pending','in_process')"),
        ),
    )

    id: Optional[int] = Field(default=None, sa_type=BigInteger, primary_key=True)
    pedido_id: int = Field(
        sa_column=Column(
            BigInteger,
            ForeignKey("pedidos.id", ondelete="CASCADE"),
            nullable=False,
        )
    )
    mp_payment_id: Optional[str] = Field(
        default=None,
        sa_column=Column(String(64), nullable=True, unique=True),
    )
    mp_status: str = Field(
        default="pending",
        sa_column=Column(String(30), nullable=False, server_default=text("'pending'")),
    )
    mp_status_detail: Optional[str] = Field(
        default=None,
        sa_column=Column(String(255), nullable=True),
    )
    external_reference: str = Field(sa_column=Column(String(100), nullable=False))
    monto: Decimal = Field(
        sa_column=Column(Numeric(10, 2), nullable=False),
    )
    idempotency_key: str = Field(
        sa_column=Column(String(100), nullable=False, unique=True),
    )
