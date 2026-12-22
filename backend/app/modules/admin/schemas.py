from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import EmailStr, Field, StrictBool, field_validator

from app.shared.schemas import BaseSchema, SanitizedStr

RolCodigo = Literal["ADMIN", "STOCK", "PEDIDOS", "CLIENT"]


class UsuarioAdminRead(BaseSchema):
    id: int
    nombre: str
    apellido: str
    email: str
    roles: list[RolCodigo]
    activo: bool
    created_at: datetime


class UsuarioAdminListResponse(BaseSchema):
    items: list[UsuarioAdminRead]
    total: int
    skip: int
    limit: int


class ActualizarUsuarioAdminRequest(BaseSchema):
    nombre: SanitizedStr = Field(min_length=2, max_length=80)
    apellido: SanitizedStr = Field(min_length=2, max_length=80)
    email: EmailStr
    roles: list[RolCodigo] = Field(min_length=1, max_length=4)

    @field_validator("email", mode="after")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.lower()

    @field_validator("roles", mode="after")
    @classmethod
    def dedupe_roles(cls, value: list[str]) -> list[str]:
        return list(dict.fromkeys(value))


class CambiarEstadoUsuarioRequest(BaseSchema):
    activo: StrictBool
