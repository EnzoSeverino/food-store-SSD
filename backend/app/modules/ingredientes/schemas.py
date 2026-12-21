from __future__ import annotations

from pydantic import Field

from app.shared.schemas import BaseSchema, SanitizedStr


class IngredientCreateRequest(BaseSchema):
    nombre: SanitizedStr = Field(min_length=1, max_length=100)
    es_alergeno: bool


class IngredientUpdateRequest(BaseSchema):
    nombre: SanitizedStr = Field(min_length=1, max_length=100)
    es_alergeno: bool


class IngredientResponse(BaseSchema):
    id: int
    nombre: str
    es_alergeno: bool


class IngredientListResponse(BaseSchema):
    items: list[IngredientResponse]
    total: int
    skip: int
    limit: int
