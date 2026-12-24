from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import BigInteger, Column, DateTime, ForeignKey, String
from sqlmodel import Field, SQLModel


class Configuracion(SQLModel, table=True):
    __tablename__ = "configuracion"

    clave: str = Field(sa_column=Column(String(50), primary_key=True))
    valor: str = Field(sa_column=Column(String(255), nullable=False))
    actualizado_por_id: Optional[int] = Field(
        default=None,
        sa_column=Column(
            BigInteger,
            ForeignKey("usuarios.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    actualizado_en: Optional[datetime] = Field(
        default=None,
        sa_column=Column(DateTime(timezone=True), nullable=True),
    )
