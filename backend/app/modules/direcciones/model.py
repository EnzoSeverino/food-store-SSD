from __future__ import annotations

from typing import Optional

from sqlalchemy import BigInteger, Boolean, Column, ForeignKey, Index, String, text
from sqlmodel import Field

from app.shared.models import TimestampMixin


class DireccionEntrega(TimestampMixin, table=True):
    __tablename__ = "direcciones"
    __table_args__ = (
        Index(
            "uq_direcciones_principal_por_usuario",
            "usuario_id",
            unique=True,
            postgresql_where=text("es_principal = true"),
        ),
    )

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
