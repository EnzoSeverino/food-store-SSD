from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Literal

from pydantic import Field, field_serializer, field_validator

from app.shared.schemas import (
    INT32_MAX,
    INT32_MIN,
    INT64_MAX,
    BaseSchema,
    HttpUrlStr,
    SanitizedStr,
    StrictIntField,
)


class ProductCategoryLink(BaseSchema):
    categoria_id: int = Field(gt=0, le=INT64_MAX)
    es_principal: bool = False


class ProductIngredientLink(BaseSchema):
    ingrediente_id: int = Field(gt=0, le=INT64_MAX)
    es_removible: bool = True


class ProductCreateRequest(BaseSchema):
    nombre: SanitizedStr = Field(min_length=1, max_length=150)
    descripcion: SanitizedStr = Field(min_length=1, max_length=2000)
    imagen_url: HttpUrlStr = Field(min_length=1, max_length=500)
    precio_base: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    stock_cantidad: StrictIntField = Field(default=0, ge=0, le=INT32_MAX)
    disponible: bool = True
    categorias: list[ProductCategoryLink] = Field(default_factory=list)
    ingredientes: list[ProductIngredientLink] = Field(default_factory=list)


class ProductUpdateRequest(BaseSchema):
    nombre: SanitizedStr = Field(min_length=1, max_length=150)
    descripcion: SanitizedStr = Field(min_length=1, max_length=2000)
    imagen_url: HttpUrlStr = Field(min_length=1, max_length=500)
    precio_base: Decimal = Field(gt=0, max_digits=10, decimal_places=2)
    disponible: bool | None = None
    categorias: list[ProductCategoryLink] | None = None
    ingredientes: list[ProductIngredientLink] | None = None


class ProductCategoriesReplaceRequest(BaseSchema):
    categorias: list[ProductCategoryLink] = Field(default_factory=list)


class ProductIngredientsReplaceRequest(BaseSchema):
    ingredientes: list[ProductIngredientLink] = Field(default_factory=list)


class ProductAvailabilityRequest(BaseSchema):
    disponible: bool


class ProductStockRequest(BaseSchema):
    operacion: Literal["incremento", "absoluto"] = "incremento"
    cantidad: StrictIntField = Field(ge=INT32_MIN, le=INT32_MAX)

    @field_validator("cantidad")
    @classmethod
    def validate_cantidad(cls, value: int, info) -> int:
        if info.data.get("operacion") == "absoluto" and value < 0:
            raise ValueError("Absolute stock cannot be negative.")
        return value


class PublicAllergenResponse(BaseSchema):
    id: int
    nombre: str


class ProductCategoryResponse(BaseSchema):
    id: int
    nombre: str
    es_principal: bool


class ProductIngredientResponse(BaseSchema):
    id: int
    nombre: str
    es_alergeno: bool
    es_removible: bool


class ProductReadBase(BaseSchema):
    id: int
    nombre: str
    descripcion: str
    imagen_url: str
    precio_base: Decimal
    disponible: bool

    @field_serializer("precio_base")
    def serialize_precio_base(self, value: Decimal) -> float:
        return float(value)


class PublicProductSummary(ProductReadBase):
    hay_stock: bool


class PublicProductDetail(PublicProductSummary):
    categorias: list[ProductCategoryResponse]
    ingredientes: list[ProductIngredientResponse]


class ManagementProductSummary(ProductReadBase):
    stock_cantidad: int
    hay_stock: bool
    deleted_at: datetime | None = None


class ManagementProductDetail(ManagementProductSummary):
    categorias: list[ProductCategoryResponse]
    ingredientes: list[ProductIngredientResponse]


class PublicProductListResponse(BaseSchema):
    items: list[PublicProductSummary]
    total: int
    skip: int
    limit: int


class ManagementProductListResponse(BaseSchema):
    items: list[ManagementProductSummary]
    total: int
    skip: int
    limit: int
