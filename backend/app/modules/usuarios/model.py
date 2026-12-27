from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Index,
    String,
    Text,
    text,
)
from sqlmodel import Field

from app.shared.models import TimestampMixin


class Rol(TimestampMixin, table=True):
    __tablename__ = "roles"

    codigo: str = Field(sa_type=String(20), primary_key=True)
    descripcion: Optional[str] = Field(default=None, sa_type=Text, nullable=True)


class Usuario(TimestampMixin, table=True):
    __tablename__ = "usuarios"
    __table_args__ = (
        CheckConstraint("email = lower(email)", name="email_lowercase"),
        Index("ix_usuarios_created_at", "created_at"),
        Index("ix_usuarios_deleted_at", "deleted_at"),
        Index(
            "ix_usuarios_nombre_trgm",
            "nombre",
            postgresql_using="gin",
            postgresql_ops={"nombre": "gin_trgm_ops"},
        ),
        Index(
            "ix_usuarios_apellido_trgm",
            "apellido",
            postgresql_using="gin",
            postgresql_ops={"apellido": "gin_trgm_ops"},
        ),
        Index(
            "ix_usuarios_email_trgm",
            "email",
            postgresql_using="gin",
            postgresql_ops={"email": "gin_trgm_ops"},
        ),
    )

    id: Optional[int] = Field(default=None, sa_type=BigInteger, primary_key=True)
    nombre: str = Field(sa_type=String(100), nullable=False)
    apellido: str = Field(sa_type=String(100), nullable=False)
    email: str = Field(sa_type=String(254), nullable=False, unique=True, index=True)
    password_hash: Optional[str] = Field(default=None, sa_type=String(255), nullable=True)
    google_sub: Optional[str] = Field(
        default=None,
        sa_type=String(255),
        nullable=True,
        unique=True,
        index=True,
    )
    activo: bool = Field(
        default=True,
        sa_type=Boolean,
        nullable=False,
        sa_column_kwargs={"server_default": text("true")},
    )
    deleted_at: Optional[datetime] = Field(default=None, sa_type=DateTime(timezone=True), nullable=True)


class UsuarioRol(TimestampMixin, table=True):
    __tablename__ = "usuarios_roles"
    __table_args__ = (
        Index("ix_usuarios_roles_rol_codigo", "rol_codigo"),
        Index("ix_usuarios_roles_asignado_por_id", "asignado_por_id"),
    )

    usuario_id: int = Field(
        sa_column=Column(
            BigInteger,
            ForeignKey("usuarios.id", ondelete="CASCADE"),
            primary_key=True,
            nullable=False,
        )
    )
    rol_codigo: str = Field(
        sa_column=Column(
            String(20),
            ForeignKey("roles.codigo"),
            primary_key=True,
            nullable=False,
        )
    )
    asignado_por_id: Optional[int] = Field(
        default=None,
        sa_column=Column(
            BigInteger,
            ForeignKey("usuarios.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
