from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import BigInteger, CheckConstraint, Column, DateTime, ForeignKey, Index, String, text
from sqlmodel import Field

from app.shared.models import TimestampMixin


class Categoria(TimestampMixin, table=True):
    __tablename__ = "categorias"
    __table_args__ = (
        CheckConstraint("id <> padre_id", name="categoria_no_self_parent"),
        Index(
            "uq_categorias_nombre_padre_activa",
            text("lower(nombre)"),
            text("coalesce(padre_id, 0)"),
            unique=True,
            postgresql_where=text("deleted_at IS NULL"),
        ),
    )

    id: Optional[int] = Field(default=None, sa_type=BigInteger, primary_key=True)
    nombre: str = Field(sa_type=String(100), nullable=False)
    padre_id: Optional[int] = Field(
        default=None,
        sa_column=Column(
            BigInteger,
            ForeignKey("categorias.id", ondelete="RESTRICT"),
            nullable=True,
            index=True,
        ),
    )
    deleted_at: Optional[datetime] = Field(default=None, sa_type=DateTime(timezone=True), nullable=True)
