from __future__ import annotations

from pydantic import Field

from app.shared.schemas import BaseSchema, SanitizedStr


class AddressCreateRequest(BaseSchema):
    calle: SanitizedStr = Field(min_length=1, max_length=200)
    numero: SanitizedStr = Field(min_length=1, max_length=20)
    piso_departamento: SanitizedStr | None = Field(default=None, max_length=50)
    ciudad: SanitizedStr = Field(min_length=1, max_length=100)
    codigo_postal: SanitizedStr = Field(min_length=1, max_length=20)


class AddressUpdateRequest(BaseSchema):
    calle: SanitizedStr = Field(min_length=1, max_length=200)
    numero: SanitizedStr = Field(min_length=1, max_length=20)
    piso_departamento: SanitizedStr | None = Field(default=None, max_length=50)
    ciudad: SanitizedStr = Field(min_length=1, max_length=100)
    codigo_postal: SanitizedStr = Field(min_length=1, max_length=20)


class AddressResponse(BaseSchema):
    id: int
    calle: str
    numero: str
    piso_departamento: str | None = None
    ciudad: str
    codigo_postal: str
    es_principal: bool
