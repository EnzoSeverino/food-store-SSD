from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal
from typing import Any, Optional

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlmodel import Field, SQLModel

from app.modules.usuarios.model import TimestampMixin

MP_STATUSES = ("pending", "in_process", "approved", "rejected", "cancelled")
ACTIVE_MP_STATUSES = ("pending", "in_process")
TERMINAL_MP_STATUSES = ("approved", "rejected", "cancelled")
WEBHOOK_EVENT_STATUSES = ("pending", "processing", "processed", "failed", "ignored")


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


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
        Index(
            "uq_pagos_pedido_aprobado",
            "pedido_id",
            unique=True,
            postgresql_where=text("mp_status = 'approved'"),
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
    requiere_reembolso: bool = Field(
        default=False,
        sa_column=Column(Boolean, nullable=False, server_default=text("false")),
    )
    incidencia_motivo: Optional[str] = Field(
        default=None,
        sa_column=Column(String(255), nullable=True),
    )


class WebhookEvent(SQLModel, table=True):
    __tablename__ = "webhook_events"
    __table_args__ = (
        CheckConstraint(
            "status IN ('pending','processing','processed','failed','ignored')",
            name="status_valido",
        ),
        Index("ix_webhook_events_resource_id", "resource_id"),
        Index("ix_webhook_events_status_received_at", "status", "received_at"),
    )

    id: Optional[int] = Field(default=None, sa_type=BigInteger, primary_key=True)
    provider: str = Field(
        default="mercadopago",
        sa_column=Column(String(30), nullable=False, server_default=text("'mercadopago'")),
    )
    resource_id: str = Field(sa_column=Column(String(128), nullable=False))
    notification_type: Optional[str] = Field(
        default=None,
        sa_column=Column(String(50), nullable=True),
    )
    x_request_id: Optional[str] = Field(
        default=None,
        sa_column=Column(String(128), nullable=True),
    )
    payload: Optional[dict[str, Any]] = Field(
        default=None,
        sa_column=Column(JSONB, nullable=True),
    )
    status: str = Field(
        default="pending",
        sa_column=Column(String(20), nullable=False, server_default=text("'pending'")),
    )
    attempts: int = Field(
        default=0,
        sa_column=Column(Integer, nullable=False, server_default=text("0")),
    )
    last_error: Optional[str] = Field(
        default=None,
        sa_column=Column(Text, nullable=True),
    )
    received_at: datetime = Field(
        default_factory=utc_now,
        sa_type=DateTime(timezone=True),
        sa_column_kwargs={"nullable": False, "server_default": func.now()},
    )
    processed_at: Optional[datetime] = Field(
        default=None,
        sa_column=Column(DateTime(timezone=True), nullable=True),
    )
