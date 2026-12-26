from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import BigInteger, Boolean, DateTime, Index, String, text
from sqlmodel import Field

from app.shared.models import TimestampMixin


class Ingrediente(TimestampMixin, table=True):
    __tablename__ = "ingredientes"
    __table_args__ = (
        Index(
            "uq_ingredientes_nombre_activo",
            text("lower(nombre)"),
            unique=True,
            postgresql_where=text("deleted_at IS NULL"),
        ),
    )

    id: Optional[int] = Field(default=None, sa_type=BigInteger, primary_key=True)
    nombre: str = Field(sa_type=String(100), nullable=False, max_length=100)
    es_alergeno: bool = Field(
        default=False,
        sa_type=Boolean,
        nullable=False,
        sa_column_kwargs={"server_default": text("false")},
    )
    deleted_at: Optional[datetime] = Field(default=None, sa_type=DateTime(timezone=True), nullable=True)
