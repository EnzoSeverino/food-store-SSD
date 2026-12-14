from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import BigInteger, CheckConstraint, Column, DateTime, ForeignKey, String, func
from sqlmodel import Field, SQLModel


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class TimestampMixin(SQLModel):
    created_at: datetime = Field(
        default_factory=utc_now,
        sa_type=DateTime(timezone=True),
        sa_column_kwargs={"nullable": False, "server_default": func.now()},
    )
    updated_at: datetime = Field(
        default_factory=utc_now,
        sa_type=DateTime(timezone=True),
        sa_column_kwargs={"nullable": False, "server_default": func.now(), "onupdate": func.now()},
    )


class Categoria(TimestampMixin, table=True):
    __tablename__ = "categorias"
    __table_args__ = (
        CheckConstraint("id <> padre_id", name="categoria_no_self_parent"),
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
