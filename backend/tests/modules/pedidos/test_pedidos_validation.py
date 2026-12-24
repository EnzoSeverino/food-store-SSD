from __future__ import annotations

import uuid
from decimal import Decimal

import pytest

from app.core.uow import UnitOfWork
from app.modules.pedidos.schemas import ValidarItemRequest
from app.modules.pedidos.service import validar_pedido
from tests.modules.pedidos.conftest import (
    PEDIDOS_BASE,
    auth_headers,
    create_product,
    seed_pedido_user,
)

VALIDAR_BASE = f"{PEDIDOS_BASE}/validar"


def _email(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}@example.com"


def _item(producto_id: int, cantidad: int = 1, precio: str = "100.00") -> ValidarItemRequest:
    return ValidarItemRequest.model_validate(
        {"producto_id": producto_id, "cantidad": cantidad, "precio_unitario": precio}
    )


@pytest.mark.asyncio
async def test_validar_pedido_valid_cart_is_read_only(db_session_factory):
    product = await create_product("Milanesa", precio="1250.00", stock=5, session_factory=db_session_factory)

    async with UnitOfWork(db_session_factory) as uow:
        result = await validar_pedido(uow, [_item(product.id, 2, "1250.00")])
        assert not uow.session.new
        assert not uow.session.dirty

    assert result == {
        "valido": True,
        "cambios_precio": [],
        "problemas": [],
        "subtotal": Decimal("2500.00"),
        "costo_envio": Decimal("50.00"),
        "total": Decimal("2550.00"),
    }

    async with UnitOfWork(db_session_factory) as uow:
        assert await uow.pedidos.list_all() == []
        assert await uow.detalles_pedido.list_all() == []
        assert await uow.historial_estados_pedido.list_all() == []
        unchanged = await uow.productos.get_by_id(product.id)
        assert unchanged.nombre == "Milanesa"
        assert unchanged.precio_base == Decimal("1250.00")
        assert unchanged.stock_cantidad == 5


@pytest.mark.asyncio
async def test_validar_pedido_aggregates_duplicate_lines_for_stock(db_session_factory):
    product = await create_product("Empanada", precio="500.00", stock=3, session_factory=db_session_factory)

    async with UnitOfWork(db_session_factory) as uow:
        result = await validar_pedido(
            uow,
            [_item(product.id, 2, "500.00"), _item(product.id, 2, "500.00")],
        )

    assert result["valido"] is False
    assert result["problemas"] == [
        {
            "producto_id": product.id,
            "nombre": "Empanada",
            "codigo": "stock_insuficiente",
            "cantidad_solicitada": 4,
            "stock_disponible": 3,
        }
    ]


@pytest.mark.asyncio
async def test_validar_pedido_reports_unavailable_deleted_and_missing_products(db_session_factory):
    unavailable = await create_product(
        "Oculto", precio="100.00", stock=5, disponible=False, session_factory=db_session_factory
    )
    deleted = await create_product(
        "Borrado",
        precio="100.00",
        stock=5,
        disponible=False,
        deleted=True,
        session_factory=db_session_factory,
    )

    async with UnitOfWork(db_session_factory) as uow:
        result = await validar_pedido(
            uow,
            [
                _item(unavailable.id, 1, "100.00"),
                _item(deleted.id, 2, "100.00"),
                _item(999_999, 3, "100.00"),
            ],
        )

    assert result["valido"] is False
    by_id = {problema["producto_id"]: problema for problema in result["problemas"]}
    assert by_id[unavailable.id]["codigo"] == "no_disponible"
    assert by_id[unavailable.id]["nombre"] == "Oculto"
    assert by_id[unavailable.id]["cantidad_solicitada"] == 1
    assert by_id[deleted.id]["codigo"] == "eliminado"
    assert by_id[deleted.id]["nombre"] == "Borrado"
    assert by_id[999_999]["codigo"] == "no_encontrado"
    assert by_id[999_999]["nombre"] is None
    assert by_id[999_999]["stock_disponible"] is None
    # P1-06: items with problems are excluded from subtotal.
    assert result["subtotal"] == Decimal("0.00")
    assert result["total"] == Decimal("50.00")


@pytest.mark.asyncio
async def test_validar_pedido_validates_exclusiones_and_excludes_invalid_from_subtotal(db_session_factory):
    from tests.modules.pedidos.conftest import create_ingredient

    cebolla = await create_ingredient("Cebolla", session_factory=db_session_factory)
    pan = await create_ingredient("Pan", session_factory=db_session_factory)
    product_ok = await create_product(
        "Hamburguesa OK",
        precio="1000.00",
        stock=5,
        ingredientes=((cebolla.id, True), (pan.id, False)),
        session_factory=db_session_factory,
    )
    product_bad = await create_product(
        "Hamburguesa Bad",
        precio="1500.00",
        stock=5,
        ingredientes=((cebolla.id, True), (pan.id, False)),
        session_factory=db_session_factory,
    )

    async with UnitOfWork(db_session_factory) as uow:
        result = await validar_pedido(
            uow,
            [
                ValidarItemRequest.model_validate(
                    {
                        "producto_id": product_ok.id,
                        "cantidad": 1,
                        "precio_unitario": "1000.00",
                        "exclusiones": [cebolla.id],
                    }
                ),
                ValidarItemRequest.model_validate(
                    {
                        "producto_id": product_bad.id,
                        "cantidad": 1,
                        "precio_unitario": "1500.00",
                        "exclusiones": [pan.id],
                    }
                ),
            ],
        )

    assert result["valido"] is False
    assert result["problemas"] == [
        {
            "producto_id": product_bad.id,
            "nombre": "Hamburguesa Bad",
            "codigo": "exclusion_invalida",
            "cantidad_solicitada": 1,
            "stock_disponible": 5,
        }
    ]
    assert result["subtotal"] == Decimal("1000.00")
    assert result["total"] == Decimal("1050.00")


def test_cantidad_max_bound_enforced():
    from pydantic import ValidationError

    from app.modules.pedidos.schemas import CANTIDAD_MAX, ItemPedidoRequest

    with pytest.raises(ValidationError):
        ValidarItemRequest.model_validate(
            {"producto_id": 1, "cantidad": CANTIDAD_MAX + 1, "precio_unitario": "10.00"}
        )
    with pytest.raises(ValidationError):
        ItemPedidoRequest.model_validate({"producto_id": 1, "cantidad": CANTIDAD_MAX + 1})


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("cart_price", "current_price", "expected_cart", "expected_current"),
    [
        ("1000.00", "1200.00", "1000.00", "1200.00"),
        ("1200.00", "1000.00", "1200.00", "1000.00"),
    ],
)
async def test_validar_pedido_reports_price_drift_both_directions(
    db_session_factory, cart_price, current_price, expected_cart, expected_current
):
    product = await create_product(
        "Milanesa", precio=current_price, stock=5, session_factory=db_session_factory
    )

    async with UnitOfWork(db_session_factory) as uow:
        result = await validar_pedido(uow, [_item(product.id, 2, cart_price)])

    assert result["valido"] is False
    assert result["problemas"] == []
    assert result["cambios_precio"] == [
        {
            "producto_id": product.id,
            "nombre": "Milanesa",
            "precio_carrito": Decimal(expected_cart),
            "precio_actual": Decimal(expected_current),
        }
    ]
    assert result["subtotal"] == Decimal(expected_current) * 2
    assert result["total"] == Decimal(expected_current) * 2 + Decimal("50.00")


@pytest.mark.asyncio
async def test_post_validar_pedido_valid_cart(client):
    email = _email("valroute")
    user_id = await seed_pedido_user(email=email)
    product = await create_product("Milanesa", precio="1250.00", stock=5)

    response = await client.post(
        VALIDAR_BASE,
        headers=auth_headers(user_id, email),
        json={"items": [{"producto_id": product.id, "cantidad": 2, "precio_unitario": "1250.00"}]},
    )

    assert response.status_code == 200
    assert response.json() == {
        "valido": True,
        "cambios_precio": [],
        "problemas": [],
        "subtotal": 2500.0,
        "costo_envio": 50.0,
        "total": 2550.0,
    }


@pytest.mark.asyncio
async def test_post_validar_pedido_reports_stock_problems_with_remaining_stock(client):
    email = _email("valstock")
    user_id = await seed_pedido_user(email=email)
    product = await create_product("Empanada", precio="500.00", stock=2)

    response = await client.post(
        VALIDAR_BASE,
        headers=auth_headers(user_id, email),
        json={"items": [{"producto_id": product.id, "cantidad": 3, "precio_unitario": "500.00"}]},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["valido"] is False
    assert body["problemas"] == [
        {
            "producto_id": product.id,
            "nombre": "Empanada",
            "codigo": "stock_insuficiente",
            "cantidad_solicitada": 3,
            "stock_disponible": 2,
        }
    ]


@pytest.mark.asyncio
async def test_post_validar_pedido_unavailable_deleted_and_not_found(client):
    email = _email("valcodes")
    user_id = await seed_pedido_user(email=email)
    unavailable = await create_product("Oculto", precio="100.00", disponible=False)
    deleted = await create_product("Borrado", precio="100.00", deleted=True)

    response = await client.post(
        VALIDAR_BASE,
        headers=auth_headers(user_id, email),
        json={
            "items": [
                {"producto_id": unavailable.id, "cantidad": 1, "precio_unitario": "100.00"},
                {"producto_id": deleted.id, "cantidad": 1, "precio_unitario": "100.00"},
                {"producto_id": 999_999, "cantidad": 1, "precio_unitario": "100.00"},
            ]
        },
    )

    assert response.status_code == 200
    codes = {p["producto_id"]: p["codigo"] for p in response.json()["problemas"]}
    assert codes == {
        unavailable.id: "no_disponible",
        deleted.id: "eliminado",
        999_999: "no_encontrado",
    }


@pytest.mark.asyncio
async def test_post_validar_pedido_aggregates_repeated_lines(client):
    email = _email("valagg")
    user_id = await seed_pedido_user(email=email)
    product = await create_product("Empanada", precio="500.00", stock=3)

    response = await client.post(
        VALIDAR_BASE,
        headers=auth_headers(user_id, email),
        json={
            "items": [
                {"producto_id": product.id, "cantidad": 2, "precio_unitario": "500.00"},
                {"producto_id": product.id, "cantidad": 2, "precio_unitario": "500.00"},
            ]
        },
    )

    assert response.status_code == 200
    problema = response.json()["problemas"][0]
    assert problema["codigo"] == "stock_insuficiente"
    assert problema["cantidad_solicitada"] == 4
    assert problema["stock_disponible"] == 3


@pytest.mark.asyncio
async def test_post_validar_pedido_reports_price_drift_increase_and_decrease(client):
    email = _email("valdrift")
    user_id = await seed_pedido_user(email=email)
    increased = await create_product("Subio", precio="1200.00", stock=5)
    decreased = await create_product("Bajo", precio="1000.00", stock=5)

    response = await client.post(
        VALIDAR_BASE,
        headers=auth_headers(user_id, email),
        json={
            "items": [
                {"producto_id": increased.id, "cantidad": 1, "precio_unitario": "1000.00"},
                {"producto_id": decreased.id, "cantidad": 1, "precio_unitario": "1200.00"},
            ]
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert body["valido"] is False
    assert body["cambios_precio"] == [
        {
            "producto_id": increased.id,
            "nombre": "Subio",
            "precio_carrito": 1000.0,
            "precio_actual": 1200.0,
        },
        {
            "producto_id": decreased.id,
            "nombre": "Bajo",
            "precio_carrito": 1200.0,
            "precio_actual": 1000.0,
        },
    ]
    assert body["subtotal"] == 2200.0
    assert body["total"] == 2250.0


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "payload",
    [
        {"items": []},
        {"items": [{"producto_id": 1, "cantidad": 0, "precio_unitario": "10.00"}]},
        {"items": [{"producto_id": 1, "cantidad": 1}]},
        {"items": [{"producto_id": 1, "cantidad": 1, "precio_unitario": "10.00"}], "extra": True},
    ],
)
async def test_post_validar_pedido_rejects_invalid_payload(client, payload):
    email = _email("valbad")
    user_id = await seed_pedido_user(email=email)

    response = await client.post(
        VALIDAR_BASE,
        headers=auth_headers(user_id, email),
        json=payload,
    )

    assert response.status_code == 400
    body = response.json()
    assert body["status"] == 400
    assert body["type"] == "urn:foodstore:error:validation"
    assert body["errors"]


@pytest.mark.asyncio
async def test_post_validar_pedido_requires_auth_and_client_or_admin(client):
    response = await client.post(VALIDAR_BASE, json={"items": []})
    assert response.status_code == 401

    email = _email("valrole")
    user_id = await seed_pedido_user(email=email, roles=("STOCK",))
    forbidden = await client.post(
        VALIDAR_BASE,
        headers=auth_headers(user_id, email, roles=("STOCK",)),
        json={"items": [{"producto_id": 1, "cantidad": 1, "precio_unitario": "10.00"}]},
    )
    assert forbidden.status_code == 403

    admin_email = _email("valadmin")
    admin_id = await seed_pedido_user(email=admin_email, roles=("ADMIN",))
    allowed = await client.post(
        VALIDAR_BASE,
        headers=auth_headers(admin_id, admin_email, roles=("ADMIN",)),
        json={"items": [{"producto_id": 1, "cantidad": 1, "precio_unitario": "10.00"}]},
    )
    assert allowed.status_code == 200
    assert allowed.json()["problemas"][0]["codigo"] == "no_encontrado"
