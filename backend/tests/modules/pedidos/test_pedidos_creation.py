from __future__ import annotations

import uuid
from decimal import Decimal

import pytest
from sqlalchemy import text

from app.core.uow import UnitOfWork
from app.modules.pedidos.repository import HistorialEstadoPedidoRepository
from app.modules.pedidos.schemas import CrearPedidoRequest
from app.modules.pedidos.service import crear_pedido
from tests.modules.pedidos.conftest import (
    PEDIDOS_BASE,
    auth_headers,
    create_address,
    create_ingredient,
    create_product,
    seed_catalogs,
    seed_pedido_user,
)

DIRECCIONES_BASE = "/api/v1/direcciones"


def _email(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}@example.com"


async def _seed_order_scenario(*, roles: tuple[str, ...] = ("CLIENT",), stock: int = 10):
    await seed_catalogs()
    email = _email("route")
    user_id = await seed_pedido_user(email=email, roles=roles)
    address = await create_address(user_id)
    product = await create_product("Milanesa", precio="1250.00", stock=stock)
    return email, user_id, address, product


def _order_payload(direccion_id: int, producto_id: int, **overrides):
    payload = {
        "direccion_id": direccion_id,
        "forma_pago_codigo": "MERCADOPAGO",
        "items": [{"producto_id": producto_id, "cantidad": 2, "precio_unitario": "1250.00"}],
    }
    payload.update(overrides)
    return payload


@pytest.mark.asyncio
async def test_post_pedido_creates_order_for_client(client):
    email, user_id, address, product = await _seed_order_scenario()

    response = await client.post(
        PEDIDOS_BASE,
        headers=auth_headers(user_id, email),
        json=_order_payload(address.id, product.id),
    )

    assert response.status_code == 201
    body = response.json()
    assert body["id"] > 0
    assert body["estado_codigo"] == "PENDIENTE"
    assert body["forma_pago_codigo"] == "MERCADOPAGO"
    assert body["subtotal"] == 2500.0
    assert body["costo_envio"] == 50.0
    assert body["total"] == 2550.0
    assert body["items"][0]["nombre_snapshot"] == "Milanesa"


@pytest.mark.asyncio
async def test_post_pedido_requires_authentication(client):
    response = await client.post(PEDIDOS_BASE, json={})

    assert response.status_code == 401
    assert response.headers["content-type"].startswith("application/problem+json")
    body = response.json()
    assert body["status"] == 401
    assert body["type"] == "urn:foodstore:error:unauthorized"


@pytest.mark.asyncio
@pytest.mark.parametrize("role", ["STOCK", "PEDIDOS"])
async def test_post_pedido_forbidden_for_non_client_roles(client, role):
    await seed_catalogs()
    email = _email(role.lower())
    user_id = await seed_pedido_user(email=email, roles=(role,))
    address = await create_address(user_id)
    product = await create_product("Milanesa", precio="1250.00", stock=10)

    response = await client.post(
        PEDIDOS_BASE,
        headers=auth_headers(user_id, email, roles=(role,)),
        json=_order_payload(address.id, product.id),
    )

    assert response.status_code == 403
    assert response.json()["type"] == "urn:foodstore:error:forbidden"


@pytest.mark.asyncio
async def test_post_pedido_allows_admin(client):
    email, user_id, address, product = await _seed_order_scenario(roles=("ADMIN",))

    response = await client.post(
        PEDIDOS_BASE,
        headers=auth_headers(user_id, email, roles=("ADMIN",)),
        json=_order_payload(address.id, product.id),
    )

    assert response.status_code == 201
    assert response.json()["estado_codigo"] == "PENDIENTE"


@pytest.mark.asyncio
async def test_post_pedido_validation_error_uses_problem_envelope(client):
    email, user_id, address, product = await _seed_order_scenario()

    response = await client.post(
        PEDIDOS_BASE,
        headers=auth_headers(user_id, email),
        json=_order_payload(address.id, product.id, items=[]),
    )

    assert response.status_code == 400
    assert response.headers["content-type"].startswith("application/problem+json")
    body = response.json()
    assert body["status"] == 400
    assert body["type"] == "urn:foodstore:error:validation"
    assert body["title"] == "Bad Request"
    assert body["detail"] == "The request is invalid."
    assert body["instance"] == PEDIDOS_BASE
    assert body["errors"]


@pytest.mark.asyncio
async def test_post_pedido_not_found_uses_problem_envelope(client):
    email, user_id, _address, product = await _seed_order_scenario()

    response = await client.post(
        PEDIDOS_BASE,
        headers=auth_headers(user_id, email),
        json=_order_payload(999_999, product.id),
    )

    assert response.status_code == 404
    assert response.headers["content-type"].startswith("application/problem+json")
    body = response.json()
    assert body["status"] == 404
    assert body["type"] == "urn:foodstore:error:not-found"
    assert body["detail"] == "Address not found."


@pytest.mark.asyncio
async def test_post_pedido_conflict_uses_problem_envelope(client):
    email, user_id, address, product = await _seed_order_scenario(stock=1)

    response = await client.post(
        PEDIDOS_BASE,
        headers=auth_headers(user_id, email),
        json=_order_payload(address.id, product.id),
    )

    assert response.status_code == 409
    assert response.headers["content-type"].startswith("application/problem+json")
    body = response.json()
    assert body["status"] == 409
    assert body["type"] == "urn:foodstore:error:conflict"
    assert "Milanesa" in body["detail"]


@pytest.mark.asyncio
async def test_post_pedido_persists_snapshots_history_and_personalizacion_array(client):
    await seed_catalogs()
    email = _email("full")
    user_id = await seed_pedido_user(email=email)
    address = await create_address(user_id)
    cebolla = await create_ingredient("Cebolla")
    tomate = await create_ingredient("Tomate")
    milanesa = await create_product(
        "Milanesa",
        precio="1250.00",
        stock=5,
        ingredientes=((cebolla.id, True), (tomate.id, True)),
    )
    pan = await create_product("Pan", precio="100.00", stock=5)

    response = await client.post(
        PEDIDOS_BASE,
        headers=auth_headers(user_id, email),
        json={
            "direccion_id": address.id,
            "forma_pago_codigo": "efectivo",
            "notas": "Sin sal",
            "items": [
                {
                    "producto_id": milanesa.id,
                    "cantidad": 2,
                    "exclusiones": [tomate.id, cebolla.id, tomate.id],
                    "nota": "Bien cocida",
                },
                {"producto_id": pan.id, "cantidad": 1},
            ],
        },
    )

    assert response.status_code == 201
    body = response.json()
    assert body["notas"] == "Sin sal"
    assert body["subtotal"] == 2600.0
    assert body["costo_envio"] == 50.0
    assert body["total"] == 2650.0
    assert body["direccion_snapshot"]["calle"] == "Av. Siempre Viva"
    assert body["items"][0]["personalizacion"] == sorted([cebolla.id, tomate.id])
    assert body["items"][0]["subtotal"] == 2500.0
    assert body["items"][1]["personalizacion"] == []
    assert body["items"][1]["subtotal"] == 100.0

    async with UnitOfWork() as uow:
        pedido = await uow.pedidos.get_by_id(body["id"])
        lineas = await uow.detalles_pedido.list_all()
        historial = await uow.historial_estados_pedido.list_all()
        tipo = await uow.session.execute(
            text(
                "SELECT udt_name FROM information_schema.columns "
                "WHERE table_name = 'detalles_pedido' AND column_name = 'personalizacion'"
            )
        )
        udt_name = tipo.scalar_one()

    assert pedido.total == Decimal("2650.00")
    assert pedido.costo_envio == Decimal("50.00")
    assert pedido.estado_codigo == "CONFIRMADO"
    assert pedido.direccion_snapshot["direccion_id"] == address.id
    assert len(lineas) == 2
    assert lineas[0].personalizacion == sorted([cebolla.id, tomate.id])
    assert lineas[1].personalizacion is None
    assert len(historial) == 2
    historial_ordered = sorted(historial, key=lambda h: h.id)
    assert historial_ordered[0].pedido_id == pedido.id
    assert historial_ordered[0].estado_desde is None
    assert historial_ordered[0].estado_nuevo == "PENDIENTE"
    assert historial_ordered[0].usuario_id == user_id
    assert historial_ordered[1].pedido_id == pedido.id
    assert historial_ordered[1].estado_desde == "PENDIENTE"
    assert historial_ordered[1].estado_nuevo == "CONFIRMADO"
    assert historial_ordered[1].usuario_id is None
    assert udt_name == "_int8"

    async with UnitOfWork() as uow:
        milanesa_after = await uow.productos.get_by_id(milanesa.id)
        pan_after = await uow.productos.get_by_id(pan.id)
    assert milanesa_after.stock_cantidad == 3
    assert pan_after.stock_cantidad == 4


@pytest.mark.asyncio
async def test_post_pedido_tarjeta_starts_pending_without_stock_decrement(client):
    await seed_catalogs()
    email = _email("tarjeta")
    user_id = await seed_pedido_user(email=email)
    address = await create_address(user_id)
    burger = await create_product("Burger Tarjeta", precio="500.00", stock=5)

    response = await client.post(
        PEDIDOS_BASE,
        headers=auth_headers(user_id, email),
        json={
            "direccion_id": address.id,
            "forma_pago_codigo": "TARJETA",
            "items": [{"producto_id": burger.id, "cantidad": 2}],
        },
    )

    assert response.status_code == 201
    body = response.json()
    assert body["estado_codigo"] == "PENDIENTE"
    assert body["forma_pago_codigo"] == "TARJETA"

    async with UnitOfWork() as uow:
        burger_after = await uow.productos.get_by_id(burger.id)
        historial = await uow.historial_estados_pedido.list_by_pedido(body["id"])
    assert burger_after.stock_cantidad == 5
    assert len(historial) == 1
    assert historial[0].estado_nuevo == "PENDIENTE"


@pytest.mark.asyncio
async def test_post_pedido_invalid_line_rolls_back_whole_order(client):
    await seed_catalogs()
    email = _email("atomic")
    user_id = await seed_pedido_user(email=email)
    address = await create_address(user_id)
    valid = await create_product("Valido", precio="100.00", stock=5)
    unavailable = await create_product("Oculto", precio="100.00", stock=5, disponible=False)

    response = await client.post(
        PEDIDOS_BASE,
        headers=auth_headers(user_id, email),
        json={
            "direccion_id": address.id,
            "forma_pago_codigo": "EFECTIVO",
            "items": [
                {"producto_id": valid.id, "cantidad": 1},
                {"producto_id": unavailable.id, "cantidad": 1},
            ],
        },
    )

    assert response.status_code == 409
    async with UnitOfWork() as uow:
        assert await uow.pedidos.list_all() == []
        assert await uow.detalles_pedido.list_all() == []
        assert await uow.historial_estados_pedido.list_all() == []


@pytest.mark.asyncio
async def test_post_pedido_failure_after_writes_rolls_back_transaction(client, monkeypatch):
    await seed_catalogs()
    email = _email("rollback")
    user_id = await seed_pedido_user(email=email)
    address = await create_address(user_id)
    product = await create_product("Milanesa", precio="1250.00", stock=5)

    async def fail_create(self, entity):
        raise RuntimeError("history insert failed")

    monkeypatch.setattr(HistorialEstadoPedidoRepository, "create", fail_create)

    with pytest.raises(RuntimeError):
        async with UnitOfWork() as uow:
            await crear_pedido(
                uow,
                usuario_id=user_id,
                data=CrearPedidoRequest.model_validate(
                    _order_payload(address.id, product.id)
                ),
            )

    async with UnitOfWork() as uow:
        assert await uow.pedidos.list_all() == []
        assert await uow.detalles_pedido.list_all() == []
        assert await uow.historial_estados_pedido.list_all() == []


@pytest.mark.asyncio
async def test_post_pedido_aggregated_duplicate_lines_over_stock(client):
    await seed_catalogs()
    email = _email("aggroute")
    user_id = await seed_pedido_user(email=email)
    address = await create_address(user_id)
    product = await create_product("Empanada", precio="500.00", stock=3)

    response = await client.post(
        PEDIDOS_BASE,
        headers=auth_headers(user_id, email),
        json={
            "direccion_id": address.id,
            "forma_pago_codigo": "EFECTIVO",
            "items": [
                {"producto_id": product.id, "cantidad": 2},
                {"producto_id": product.id, "cantidad": 2, "nota": "Sin morron"},
            ],
        },
    )

    assert response.status_code == 409
    detail = response.json()["detail"]
    assert "Empanada" in detail
    assert "3" in detail
    async with UnitOfWork() as uow:
        assert await uow.pedidos.list_all() == []
        assert await uow.detalles_pedido.list_all() == []
        assert await uow.historial_estados_pedido.list_all() == []


@pytest.mark.asyncio
@pytest.mark.parametrize("case", ["deleted", "unavailable", "missing"])
async def test_post_pedido_rejects_deleted_unavailable_or_missing_product(client, case):
    await seed_catalogs()
    email = _email(f"prod-{case}")
    user_id = await seed_pedido_user(email=email)
    address = await create_address(user_id)
    if case == "deleted":
        product = await create_product("Borrado", precio="100.00", stock=5, deleted=True)
        producto_id = product.id
    elif case == "unavailable":
        product = await create_product("Oculto", precio="100.00", stock=5, disponible=False)
        producto_id = product.id
    else:
        producto_id = 999_999

    response = await client.post(
        PEDIDOS_BASE,
        headers=auth_headers(user_id, email),
        json=_order_payload(address.id, producto_id),
    )

    assert response.status_code == 409
    assert response.headers["content-type"].startswith("application/problem+json")
    async with UnitOfWork() as uow:
        assert await uow.pedidos.list_all() == []


@pytest.mark.asyncio
async def test_post_pedido_foreign_address_returns_404_without_creating_order(client):
    await seed_catalogs()
    owner_email = _email("addrowner")
    other_email = _email("addrother")
    owner_id = await seed_pedido_user(email=owner_email)
    other_id = await seed_pedido_user(email=other_email)
    foreign_address = await create_address(owner_id)
    product = await create_product("Milanesa", precio="1250.00", stock=5)

    response = await client.post(
        PEDIDOS_BASE,
        headers=auth_headers(other_id, other_email),
        json=_order_payload(foreign_address.id, product.id),
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Address not found."
    async with UnitOfWork() as uow:
        assert await uow.pedidos.list_all() == []


@pytest.mark.asyncio
async def test_post_pedido_rejects_disabled_and_unknown_payment_method(client):
    await seed_catalogs()
    email = _email("payroute")
    user_id = await seed_pedido_user(email=email)
    address = await create_address(user_id)
    product = await create_product("Milanesa", precio="1250.00", stock=5)
    async with UnitOfWork() as uow:
        forma = await uow.formas_pago.get_by_id("TRANSFERENCIA")
        forma.habilitado = False
        await uow.session.flush()

    for codigo in ("TRANSFERENCIA", "NOEXISTE"):
        response = await client.post(
            PEDIDOS_BASE,
            headers=auth_headers(user_id, email),
            json=_order_payload(address.id, product.id, forma_pago_codigo=codigo),
        )
        assert response.status_code == 400
        body = response.json()
        assert body["type"] == "urn:foodstore:error:validation"
        assert any(err["field"] == "forma_pago_codigo" for err in body["errors"])

    async with UnitOfWork() as uow:
        assert await uow.pedidos.list_all() == []


@pytest.mark.asyncio
async def test_post_pedido_rejects_invalid_foreign_and_non_removable_exclusions(client):
    await seed_catalogs()
    email = _email("exclroute")
    user_id = await seed_pedido_user(email=email)
    address = await create_address(user_id)
    cebolla = await create_ingredient("Cebolla")
    tomate = await create_ingredient("Tomate")
    ajo = await create_ingredient("Ajo")
    product = await create_product(
        "Milanesa",
        precio="1250.00",
        stock=5,
        ingredientes=((cebolla.id, True), (tomate.id, False)),
    )

    for exclusiones in ([ajo.id], [tomate.id], [cebolla.id, ajo.id]):
        response = await client.post(
            PEDIDOS_BASE,
            headers=auth_headers(user_id, email),
            json={
                "direccion_id": address.id,
                "forma_pago_codigo": "EFECTIVO",
                "items": [
                    {
                        "producto_id": product.id,
                        "cantidad": 1,
                        "exclusiones": exclusiones,
                    }
                ],
            },
        )
        assert response.status_code == 400
        assert any(err["field"] == "items.0.exclusiones" for err in response.json()["errors"])

    async with UnitOfWork() as uow:
        assert await uow.pedidos.list_all() == []


@pytest.mark.asyncio
async def test_post_pedido_rejects_price_mismatch_with_precio_unitario(client):
    await seed_catalogs()
    email = _email("priceroute")
    user_id = await seed_pedido_user(email=email)
    address = await create_address(user_id)
    product = await create_product("Milanesa", precio="1250.00", stock=5)

    response = await client.post(
        PEDIDOS_BASE,
        headers=auth_headers(user_id, email),
        json=_order_payload(address.id, product.id, items=[{
            "producto_id": product.id,
            "cantidad": 1,
            "precio_unitario": "1000.00",
        }]),
    )

    assert response.status_code == 409
    detail = response.json()["detail"]
    assert "Milanesa" in detail
    assert "1000.00" in detail
    assert "1250.00" in detail
    async with UnitOfWork() as uow:
        assert await uow.pedidos.list_all() == []


@pytest.mark.asyncio
async def test_post_pedido_snapshots_immutable_after_product_and_address_changes(client):
    await seed_catalogs()
    email = _email("snap")
    user_id = await seed_pedido_user(email=email)
    address = await create_address(user_id)
    product = await create_product("Milanesa", precio="1250.00", stock=5)

    created = await client.post(
        PEDIDOS_BASE,
        headers=auth_headers(user_id, email),
        json=_order_payload(address.id, product.id),
    )
    assert created.status_code == 201
    order_id = created.json()["id"]

    async with UnitOfWork() as uow:
        stored_product = await uow.productos.get_by_id(product.id)
        stored_product.nombre = "Milanesa Napolitana"
        stored_product.precio_base = Decimal("2000.00")
        await uow.session.flush()

    edited = await client.put(
        f"{DIRECCIONES_BASE}/{address.id}",
        headers=auth_headers(user_id, email),
        json={
            "calle": "Calle Editada",
            "numero": "999",
            "piso_departamento": None,
            "ciudad": "Otra Ciudad",
            "codigo_postal": "9999",
        },
    )
    assert edited.status_code == 200

    async with UnitOfWork() as uow:
        pedido = await uow.pedidos.get_by_id(order_id)
        linea = (await uow.detalles_pedido.list_all())[0]
        assert pedido.direccion_snapshot["calle"] == "Av. Siempre Viva"
        assert pedido.direccion_snapshot["ciudad"] == "Springfield"
        assert pedido.total == Decimal("2550.00")
        assert linea.nombre_snapshot == "Milanesa"
        assert linea.precio_snapshot == Decimal("1250.00")

    deleted = await client.delete(
        f"{DIRECCIONES_BASE}/{address.id}",
        headers=auth_headers(user_id, email),
    )
    assert deleted.status_code == 204

    async with UnitOfWork() as uow:
        pedido = await uow.pedidos.get_by_id(order_id)
        linea = (await uow.detalles_pedido.list_all())[0]
        assert pedido.direccion_id is None
        assert pedido.direccion_snapshot["direccion_id"] == address.id
        assert pedido.direccion_snapshot["calle"] == "Av. Siempre Viva"
        assert pedido.total == Decimal("2550.00")
        assert linea.nombre_snapshot == "Milanesa"
        assert linea.precio_snapshot == Decimal("1250.00")
