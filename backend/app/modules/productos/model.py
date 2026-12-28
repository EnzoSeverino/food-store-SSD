from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Optional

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
    text,
)
from sqlmodel import Field

from app.shared.models import TimestampMixin


class Producto(TimestampMixin, table=True):
    __tablename__ = "productos"
    __table_args__ = (
        CheckConstraint("precio_base >= 0", name="precio_no_negativo"),
        CheckConstraint("stock_cantidad >= 0", name="stock_no_negativo"),
        Index(
            "ix_productos_nombre_trgm",
            "nombre",
            postgresql_using="gin",
            postgresql_ops={"nombre": "gin_trgm_ops"},
        ),
    )

    id: Optional[int] = Field(default=None, sa_type=BigInteger, primary_key=True)
    nombre: str = Field(sa_type=String(150), nullable=False, sa_column_kwargs={"index": True})
    descripcion: str = Field(sa_type=Text, nullable=False)
    imagen_url: str = Field(sa_type=String(500), nullable=False)
    precio_base: Decimal = Field(sa_type=Numeric(10, 2), nullable=False)
    stock_cantidad: int = Field(
        default=0,
        sa_type=Integer,
        nullable=False,
        sa_column_kwargs={"server_default": text("0")},
    )
    disponible: bool = Field(
        default=True,
        sa_type=Boolean,
        nullable=False,
        sa_column_kwargs={"server_default": text("true"), "index": True},
    )
    deleted_at: Optional[datetime] = Field(
        default=None,
        sa_type=DateTime(timezone=True),
        nullable=True,
        sa_column_kwargs={"index": True},
    )


class ProductoCategoria(TimestampMixin, table=True):
    __tablename__ = "producto_categorias"
    __table_args__ = (
        Index(
            "uq_producto_categorias_principal",
            "producto_id",
            unique=True,
            postgresql_where=text("es_principal = true"),
        ),
        Index("ix_producto_categorias_categoria_id", "categoria_id"),
    )

    producto_id: int = Field(
        sa_column=Column(
            BigInteger,
            ForeignKey("productos.id", ondelete="CASCADE"),
            primary_key=True,
            nullable=False,
        )
    )
    categoria_id: int = Field(
        sa_column=Column(
            BigInteger,
            ForeignKey("categorias.id", ondelete="RESTRICT"),
            primary_key=True,
            nullable=False,
        )
    )
    es_principal: bool = Field(
        default=False,
        sa_type=Boolean,
        nullable=False,
        sa_column_kwargs={"server_default": text("false")},
    )


class ProductoIngrediente(TimestampMixin, table=True):
    __tablename__ = "producto_ingredientes"
    __table_args__ = (
        Index("ix_producto_ingredientes_ingrediente_id", "ingrediente_id"),
    )

    producto_id: int = Field(
        sa_column=Column(
            BigInteger,
            ForeignKey("productos.id", ondelete="CASCADE"),
            primary_key=True,
            nullable=False,
        )
    )
    ingrediente_id: int = Field(
        sa_column=Column(
            BigInteger,
            ForeignKey("ingredientes.id", ondelete="RESTRICT"),
            primary_key=True,
            nullable=False,
        )
    )
    es_removible: bool = Field(
        default=True,
        sa_type=Boolean,
        nullable=False,
        sa_column_kwargs={"server_default": text("true")},
    )
