from __future__ import annotations

from sqlalchemy import Boolean, Column, Integer, String, Text, text
from sqlmodel import Field, SQLModel


class EstadoPedido(SQLModel, table=True):
    __tablename__ = "estados_pedido"

    codigo: str = Field(sa_column=Column(String(30), primary_key=True))
    descripcion: str = Field(sa_column=Column(Text, nullable=False))
    orden: int = Field(sa_column=Column(Integer, nullable=False))
    es_terminal: bool = Field(
        default=False,
        sa_column=Column(Boolean, nullable=False, server_default=text("false")),
    )
