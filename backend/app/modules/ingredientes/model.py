from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import BigInteger, Boolean, DateTime, String
from sqlmodel import Field

from app.modules.categorias.model import TimestampMixin


class Ingrediente(TimestampMixin, table=True):
    __tablename__ = "ingredientes"

    id: Optional[int] = Field(default=None, sa_type=BigInteger, primary_key=True)
    nombre: str = Field(sa_type=String(100), nullable=False, max_length=100)
    es_alergeno: bool = Field(default=False, sa_type=Boolean, nullable=False)
    deleted_at: Optional[datetime] = Field(default=None, sa_type=DateTime(timezone=True), nullable=True)
