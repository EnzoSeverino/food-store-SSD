from __future__ import annotations

from datetime import datetime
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
    desc,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlmodel import Field, SQLModel

from app.shared.models import TimestampMixin, utc_now


class EstadoPedido(SQLModel, table=True):
    __tablename__ = "estados_pedido"

    codigo: str = Field(sa_column=Column(String(30), primary_key=True))
    descripcion: str = Field(sa_column=Column(Text, nullable=False))
    orden: int = Field(sa_column=Column(Integer, nullable=False))
    es_terminal: bool = Field(
        default=False,
        sa_column=Column(Boolean, nullable=False, server_default=text("false")),
    )


class Pedido(TimestampMixin, table=True):
    __tablename__ = "pedidos"
    __table_args__ = (
        CheckConstraint("costo_envio >= 0", name="costo_envio_no_negativo"),
        CheckConstraint("total >= 0", name="total_no_negativo"),
        Index("ix_pedidos_estado_codigo", "estado_codigo"),
        Index("ix_pedidos_created_at", "created_at"),
        Index("ix_pedidos_direccion_id", "direccion_id"),
        Index("ix_pedidos_usuario_created_at", "usuario_id", desc("created_at")),
        Index("ix_pedidos_estado_created_at", "estado_codigo", "created_at"),
    )

    id: Optional[int] = Field(default=None, sa_type=BigInteger, primary_key=True)
    usuario_id: int = Field(
        sa_column=Column(
            BigInteger,
            ForeignKey("usuarios.id", ondelete="RESTRICT"),
            nullable=False,
            index=True,
        )
    )
    estado_codigo: str = Field(
        sa_column=Column(
            String(30),
            ForeignKey("estados_pedido.codigo"),
            nullable=False,
        )
    )
    forma_pago_codigo: str = Field(
        sa_column=Column(
            String(30),
            ForeignKey("formas_pago.codigo"),
            nullable=False,
        )
    )
    direccion_id: Optional[int] = Field(
        default=None,
        sa_column=Column(
            BigInteger,
            ForeignKey("direcciones.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    direccion_snapshot: dict[str, Any] = Field(sa_column=Column(JSONB, nullable=False))
    notas: Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    costo_envio: Decimal = Field(
        default=Decimal("50.00"),
        sa_column=Column(Numeric(10, 2), nullable=False, server_default=text("50.00")),
    )
    total: Decimal = Field(sa_column=Column(Numeric(10, 2), nullable=False))


class DetallePedido(TimestampMixin, table=True):
    __tablename__ = "detalles_pedido"
    __table_args__ = (
        CheckConstraint("precio_snapshot >= 0", name="precio_snapshot_no_negativo"),
        CheckConstraint("cantidad >= 1", name="cantidad_minima"),
    )

    id: Optional[int] = Field(default=None, sa_type=BigInteger, primary_key=True)
    pedido_id: int = Field(
        sa_column=Column(
            BigInteger,
            ForeignKey("pedidos.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        )
    )
    producto_id: int = Field(
        sa_column=Column(
            BigInteger,
            ForeignKey("productos.id", ondelete="RESTRICT"),
            nullable=False,
            index=True,
        )
    )
    nombre_snapshot: str = Field(sa_column=Column(String(200), nullable=False))
    precio_snapshot: Decimal = Field(sa_column=Column(Numeric(10, 2), nullable=False))
    cantidad: int = Field(sa_column=Column(Integer, nullable=False))
    personalizacion: Optional[list[int]] = Field(
        default=None,
        sa_column=Column(ARRAY(BigInteger), nullable=True),
    )
    nota: Optional[str] = Field(default=None, sa_column=Column(String(200), nullable=True))


class HistorialEstadoPedido(SQLModel, table=True):
    __tablename__ = "historial_estados_pedido"
    __table_args__ = (
        Index("ix_historial_estados_pedido_usuario_id", "usuario_id"),
    )

    id: Optional[int] = Field(default=None, sa_type=BigInteger, primary_key=True)
    pedido_id: int = Field(
        sa_column=Column(
            BigInteger,
            ForeignKey("pedidos.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        )
    )
    estado_desde: Optional[str] = Field(
        default=None,
        sa_column=Column(
            String(30),
            ForeignKey("estados_pedido.codigo"),
            nullable=True,
        ),
    )
    estado_nuevo: str = Field(
        sa_column=Column(
            String(30),
            ForeignKey("estados_pedido.codigo"),
            nullable=False,
        )
    )
    usuario_id: Optional[int] = Field(
        default=None,
        sa_column=Column(
            BigInteger,
            ForeignKey("usuarios.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    motivo: Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    created_at: datetime = Field(
        default_factory=utc_now,
        sa_type=DateTime(timezone=True),
        sa_column_kwargs={"nullable": False, "server_default": func.now()},
    )
