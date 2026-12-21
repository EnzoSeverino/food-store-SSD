from __future__ import annotations

from typing import Optional

from sqlalchemy import BigInteger, Boolean, Column, DateTime, ForeignKey, String, func, text
from sqlmodel import Field

from app.modules.usuarios.model import TimestampMixin


class DireccionEntrega(TimestampMixin, table=True):
    __tablename__ = "direcciones"

    id: Optional[int] = Field(default=None, sa_type=BigInteger, primary_key=True)
    usuario_id: int = Field(
        sa_column=Column(
            BigInteger,
            ForeignKey("usuarios.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        )
    )
    calle: str = Field(sa_type=String(200), nullable=False)
    numero: str = Field(sa_type=String(20), nullable=False)
    piso_departamento: Optional[str] = Field(default=None, sa_type=String(50), nullable=True)
    ciudad: str = Field(sa_type=String(100), nullable=False)
    codigo_postal: str = Field(sa_type=String(20), nullable=False)
    es_principal: bool = Field(
        default=False,
        sa_type=Boolean,
        nullable=False,
        sa_column_kwargs={"server_default": text("false")},
    )
