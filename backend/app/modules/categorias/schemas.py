from __future__ import annotations

from pydantic import Field

from app.shared.schemas import BaseSchema, SanitizedStr


class CategoryCreateRequest(BaseSchema):
    nombre: SanitizedStr = Field(min_length=1, max_length=100)
    padre_id: int | None = None


class CategoryUpdateRequest(BaseSchema):
    nombre: SanitizedStr = Field(min_length=1, max_length=100)
    padre_id: int | None = None


class CategoryResponse(BaseSchema):
    id: int
    nombre: str
    padre_id: int | None = None


class CategoryTreeNode(BaseSchema):
    id: int
    nombre: str
    padre_id: int | None = None
    subcategories: list["CategoryTreeNode"] = Field(default_factory=list)


CategoryTreeNode.model_rebuild()
