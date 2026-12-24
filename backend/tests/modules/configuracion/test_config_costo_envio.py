from __future__ import annotations

from decimal import Decimal

import pytest

from app.core.uow import UnitOfWork
from tests.modules.configuracion.conftest import (
    CONFIG_BASE,
    auth_headers,
    seed_config_user,
)
from tests.modules.pedidos.conftest import (
    PEDIDOS_BASE,
    create_address,
    create_product,
    seed_catalogs,
    seed_pedido_user,
)

VALIDAR_URL = f"{PEDIDOS_BASE}/validar"


def _order_payload(direccion_id: int, producto_id: int) -> dict:
    return {
        "direccion_id": direccion_id,
        "forma_pago_codigo": "EFECTIVO",
        "items": [
            {
                "producto_id": producto_id,
                "cantidad": 2,
                "precio_unitario": "1250.00",
            }
        ],
    }


def _validate_payload(producto_id: int) -> dict:
    return {
        "items": [
            {
                "producto_id": producto_id,
                "cantidad": 2,
                "precio_unitario": "1250.00",
            }
        ]
    }


async def _seed_admin(email: str = "admin@example.com") -> tuple[int, dict[str, str]]:
    user_id = await seed_config_user(email=email, roles=("ADMIN",))
    return user_id, auth_headers(user_id, email, ("ADMIN",))


async def _seed_client(
    email: str = "client@example.com",
) -> tuple[int, dict[str, str]]:
    user_id = await seed_pedido_user(email=email, roles=("CLIENT",))
    return user_id, auth_headers(user_id, email, ("CLIENT",))


async def _set_costo_envio(client, headers: dict[str, str], valor: str) -> None:
    response = await client.put(
        CONFIG_BASE,
        headers=headers,
        json={"items": [{"clave": "costo_envio", "valor": valor}]},
    )
    assert response.status_code == 200


@pytest.mark.asyncio
async def test_configured_shipping_cost_used_by_order_creation(client):
    await seed_catalogs()
    _, admin_headers = await _seed_admin()
    client_id, client_headers = await _seed_client()
    address = await create_address(client_id)
    product = await create_product("Milanesa", precio="1250.00", stock=10)

    await _set_costo_envio(client, admin_headers, "75")

    response = await client.post(
        PEDIDOS_BASE,
        headers=client_headers,
        json=_order_payload(address.id, product.id),
    )

    assert response.status_code == 201
    body = response.json()
    assert body["subtotal"] == 2500.0
    assert body["costo_envio"] == 75.0
    assert body["total"] == 2575.0

    async with UnitOfWork() as uow:
        pedido = await uow.pedidos.get_by_id(body["id"])
    assert pedido is not None
    assert pedido.costo_envio == Decimal("75.00")
    assert pedido.total == Decimal("2575.00")


@pytest.mark.asyncio
async def test_configured_shipping_cost_used_by_pre_checkout(client):
    _, admin_headers = await _seed_admin()
    _, client_headers = await _seed_client()
    product = await create_product("Milanesa", precio="1250.00", stock=10)

    await _set_costo_envio(client, admin_headers, "75.00")

    response = await client.post(
        VALIDAR_URL,
        headers=client_headers,
        json=_validate_payload(product.id),
    )

    assert response.status_code == 200
    assert response.json() == {
        "valido": True,
        "cambios_precio": [],
        "problemas": [],
        "subtotal": 2500.0,
        "costo_envio": 75.0,
        "total": 2575.0,
    }
    async with UnitOfWork() as uow:
        assert await uow.pedidos.list_all() == []


@pytest.mark.asyncio
async def test_missing_configuration_falls_back_to_default_shipping_cost(client):
    await seed_catalogs()
    client_id, client_headers = await _seed_client()
    address = await create_address(client_id)
    product = await create_product("Milanesa", precio="1250.00", stock=10)

    validation = await client.post(
        VALIDAR_URL,
        headers=client_headers,
        json=_validate_payload(product.id),
    )
    created = await client.post(
        PEDIDOS_BASE,
        headers=client_headers,
        json=_order_payload(address.id, product.id),
    )

    assert validation.status_code == 200
    assert validation.json()["costo_envio"] == 50.0
    assert validation.json()["total"] == 2550.0
    assert created.status_code == 201
    assert created.json()["costo_envio"] == 50.0
    assert created.json()["total"] == 2550.0

    async with UnitOfWork() as uow:
        pedido = await uow.pedidos.get_by_id(created.json()["id"])
    assert pedido is not None
    assert pedido.costo_envio == Decimal("50.00")
    assert pedido.total == Decimal("2550.00")


@pytest.mark.asyncio
async def test_unreadable_stored_shipping_cost_falls_back_to_default(client):
    await seed_catalogs()
    client_id, client_headers = await _seed_client()
    address = await create_address(client_id)
    product = await create_product("Milanesa", precio="1250.00", stock=10)

    async with UnitOfWork() as uow:
        await uow.configuracion.upsert("costo_envio", "no-es-un-numero", actor_id=None)

    validation = await client.post(
        VALIDAR_URL,
        headers=client_headers,
        json=_validate_payload(product.id),
    )
    created = await client.post(
        PEDIDOS_BASE,
        headers=client_headers,
        json=_order_payload(address.id, product.id),
    )

    assert validation.status_code == 200
    assert validation.json()["costo_envio"] == 50.0
    assert validation.json()["total"] == 2550.0
    assert created.status_code == 201
    assert created.json()["costo_envio"] == 50.0
    assert created.json()["total"] == 2550.0


@pytest.mark.asyncio
async def test_existing_order_keeps_stored_shipping_cost_after_config_change(client):
    await seed_catalogs()
    _, admin_headers = await _seed_admin()
    client_id, client_headers = await _seed_client()
    address = await create_address(client_id)
    product = await create_product("Milanesa", precio="1250.00", stock=10)

    created = await client.post(
        PEDIDOS_BASE,
        headers=client_headers,
        json=_order_payload(address.id, product.id),
    )
    assert created.status_code == 201
    order_id = created.json()["id"]
    assert created.json()["costo_envio"] == 50.0

    await _set_costo_envio(client, admin_headers, "90")

    detail = await client.get(f"{PEDIDOS_BASE}/{order_id}", headers=client_headers)
    assert detail.status_code == 200
    assert detail.json()["costo_envio"] == 50.0
    assert detail.json()["total"] == 2550.0

    async with UnitOfWork() as uow:
        pedido = await uow.pedidos.get_by_id(order_id)
    assert pedido is not None
    assert pedido.costo_envio == Decimal("50.00")
    assert pedido.total == Decimal("2550.00")

    validation = await client.post(
        VALIDAR_URL,
        headers=client_headers,
        json=_validate_payload(product.id),
    )
    assert validation.status_code == 200
    assert validation.json()["costo_envio"] == 90.0
    assert validation.json()["total"] == 2590.0
