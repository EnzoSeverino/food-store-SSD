from __future__ import annotations

from decimal import Decimal

import pytest
from pydantic import ValidationError

from app.modules.productos.schemas import (
    ManagementProductDetail,
    ProductAvailabilityRequest,
    ProductCreateRequest,
    ProductStockRequest,
    ProductUpdateRequest,
    PublicProductDetail,
)


def base_payload(**overrides) -> dict:
    payload = {
        "nombre": "Agua Mineral",
        "descripcion": "Botella sin gas",
        "imagen_url": "https://example.com/agua.png",
        "precio_base": "10.50",
    }
    payload.update(overrides)
    return payload


def test_create_request_accepts_valid_payload_and_defaults():
    request = ProductCreateRequest.model_validate(base_payload())

    assert request.nombre == "Agua Mineral"
    assert request.precio_base == Decimal("10.50")
    assert request.stock_cantidad == 0
    assert request.disponible is True
    assert request.categorias == []
    assert request.ingredientes == []


def test_create_request_accepts_associations():
    request = ProductCreateRequest.model_validate(
        base_payload(
            categorias=[{"categoria_id": 1, "es_principal": True}],
            ingredientes=[{"ingrediente_id": 2, "es_removible": False}],
        )
    )

    assert request.categorias[0].categoria_id == 1
    assert request.categorias[0].es_principal is True
    assert request.ingredientes[0].ingrediente_id == 2
    assert request.ingredientes[0].es_removible is False


@pytest.mark.parametrize("price", ["0", "0.00", "-1.00"])
def test_create_request_rejects_non_positive_price(price):
    with pytest.raises(ValidationError):
        ProductCreateRequest.model_validate(base_payload(precio_base=price))


def test_create_request_rejects_price_with_more_than_two_decimals():
    with pytest.raises(ValidationError):
        ProductCreateRequest.model_validate(base_payload(precio_base="10.123"))


def test_create_request_rejects_negative_stock():
    with pytest.raises(ValidationError):
        ProductCreateRequest.model_validate(base_payload(stock_cantidad=-1))


def test_create_request_rejects_non_integer_stock():
    with pytest.raises(ValidationError):
        ProductCreateRequest.model_validate(base_payload(stock_cantidad="5"))


def test_create_request_rejects_unknown_field():
    with pytest.raises(ValidationError):
        ProductCreateRequest.model_validate(base_payload(descuento=10))


def test_create_request_rejects_blank_required_strings():
    with pytest.raises(ValidationError):
        ProductCreateRequest.model_validate(base_payload(nombre="   "))


def test_create_request_sanitizes_strings():
    request = ProductCreateRequest.model_validate(base_payload(nombre="<b>Agua</b>"))

    assert request.nombre == "Agua"


def test_update_request_rejects_stock_cantidad_as_unknown_field():
    with pytest.raises(ValidationError):
        ProductUpdateRequest.model_validate(base_payload(stock_cantidad=5))


def test_update_request_allows_optional_availability_and_associations():
    request = ProductUpdateRequest.model_validate(base_payload())

    assert request.disponible is None
    assert request.categorias is None
    assert request.ingredientes is None


def test_update_request_rejects_invalid_price():
    with pytest.raises(ValidationError):
        ProductUpdateRequest.model_validate(base_payload(precio_base="-5.00"))


def test_availability_request_requires_boolean_and_rejects_unknown_field():
    with pytest.raises(ValidationError):
        ProductAvailabilityRequest.model_validate({})
    with pytest.raises(ValidationError):
        ProductAvailabilityRequest.model_validate({"disponible": True, "extra": 1})


def test_stock_request_increment_allows_negative_cantidad():
    request = ProductStockRequest.model_validate({"cantidad": -3})

    assert request.operacion == "incremento"
    assert request.cantidad == -3


def test_stock_request_absoluto_requires_non_negative_cantidad():
    request = ProductStockRequest.model_validate({"cantidad": 0, "operacion": "absoluto"})
    assert request.cantidad == 0

    with pytest.raises(ValidationError):
        ProductStockRequest.model_validate({"cantidad": -1, "operacion": "absoluto"})


def test_stock_request_rejects_non_integer_cantidad_and_invalid_operacion():
    with pytest.raises(ValidationError):
        ProductStockRequest.model_validate({"cantidad": 1.5})
    with pytest.raises(ValidationError):
        ProductStockRequest.model_validate({"cantidad": 1, "operacion": "restar"})


def test_public_detail_serializes_price_as_json_number_and_hides_stock():
    detail = PublicProductDetail.model_validate(
        {
            "id": 1,
            "nombre": "Agua",
            "descripcion": "Sin gas",
            "imagen_url": "https://example.com/agua.png",
            "precio_base": Decimal("250.50"),
            "disponible": True,
            "hay_stock": True,
            "categorias": [],
            "ingredientes": [],
        }
    )

    dumped = detail.model_dump(mode="json")
    assert isinstance(dumped["precio_base"], float)
    assert dumped["precio_base"] == 250.5
    assert "stock_cantidad" not in dumped


def test_management_detail_includes_stock_and_deleted_at():
    detail = ManagementProductDetail.model_validate(
        {
            "id": 1,
            "nombre": "Agua",
            "descripcion": "Sin gas",
            "imagen_url": "https://example.com/agua.png",
            "precio_base": Decimal("10.00"),
            "disponible": True,
            "stock_cantidad": 4,
            "hay_stock": True,
            "deleted_at": None,
            "categorias": [],
            "ingredientes": [],
        }
    )

    assert detail.stock_cantidad == 4
    assert detail.hay_stock is True
    assert detail.deleted_at is None


@pytest.mark.parametrize(
    "bad_url",
    ["javascript:alert(1)", "data:image/svg+xml,<svg/>", "/relative/img.png"],
)
def test_product_create_rejects_unsafe_imagen_url(bad_url):
    with pytest.raises(ValidationError):
        ProductCreateRequest.model_validate(
            {
                "nombre": "Agua",
                "descripcion": "Sin gas",
                "imagen_url": bad_url,
                "precio_base": Decimal("10.00"),
            }
        )


def test_product_create_preserves_ampersand_in_text_and_url():
    req = ProductCreateRequest.model_validate(
        {
            "nombre": "Mac & Cheese",
            "descripcion": "<b>Queso</b> & pasta",
            "imagen_url": "https://cdn.example.com/mac.jpg?w=800&q=80",
            "precio_base": Decimal("15.00"),
        }
    )
    assert req.nombre == "Mac & Cheese"
    assert req.descripcion == "Queso & pasta"
    assert req.imagen_url == "https://cdn.example.com/mac.jpg?w=800&q=80"


def test_product_create_rejects_stock_over_int32():
    with pytest.raises(ValidationError):
        ProductCreateRequest.model_validate(
            {
                "nombre": "Agua",
                "descripcion": "Sin gas",
                "imagen_url": "https://example.com/agua.png",
                "precio_base": Decimal("10.00"),
                "stock_cantidad": 2_147_483_648,
            }
        )
