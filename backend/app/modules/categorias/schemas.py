from __future__ import annotations

from pydantic import Field

from app.shared.schemas import BaseSchema, INT64_MAX, SanitizedStr


class CategoryCreateRequest(BaseSchema):
    nombre: SanitizedStr = Field(min_length=1, max_length=100)
    padre_id: int | None = Field(default=None, gt=0, le=INT64_MAX)


class CategoryUpdateRequest(BaseSchema):
    nombre: SanitizedStr = Field(min_length=1, max_length=100)
    padre_id: int | None = Field(default=None, gt=0, le=INT64_MAX)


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
