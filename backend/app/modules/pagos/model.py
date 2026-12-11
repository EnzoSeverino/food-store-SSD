from __future__ import annotations

from sqlalchemy import Boolean, Column, String, Text, text
from sqlmodel import Field, SQLModel


class FormaPago(SQLModel, table=True):
    __tablename__ = "formas_pago"

    codigo: str = Field(sa_column=Column(String(30), primary_key=True))
    descripcion: str = Field(sa_column=Column(Text, nullable=False))
    habilitado: bool = Field(default=True, sa_column=Column(Boolean, nullable=False, server_default=text("true")))
