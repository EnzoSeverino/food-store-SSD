from __future__ import annotations

import uuid
from decimal import Decimal

import pytest

from app.core.uow import UnitOfWork
from tests.modules.pedidos.conftest import (
    PEDIDOS_BASE,
    append_transition,
    auth_headers,
    create_address,
    create_ingredient,
    create_order,
    create_product,
    seed_catalogs,
    seed_pedido_user,
)

DETAIL_FIELDS = {
    "id",
    "estado_codigo",
    "forma_pago_codigo",
    "notas",
    "direccion_snapshot",
    "cliente",
    "items",
    "historial",
    "subtotal",
    "costo_envio",
    "total",
    "created_at",
    "updated_at",
}
ITEM_FIELDS = {
    "producto_id",
    "nombre_snapshot",
    "precio_snapshot",
    "cantidad",
    "personalizacion",
    "exclusiones",
    "nota",
    "subtotal",
}
CLIENTE_FIELDS = {"id", "nombre", "apellido", "email"}
ADDRESS_SNAPSHOT_FIELDS = {
    "direccion_id",
    "calle",
    "numero",
    "piso_departamento",
    "ciudad",
    "codigo_postal",
}


def _email(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}@example.com"


def _detail_url(pedido_id: int) -> str:
    return f"{PEDIDOS_BASE}/{pedido_id}"


async def _seed_user(
    *,
    roles: tuple[str, ...] = ("CLIENT",),
    nombre: str = "Pedido",
    apellido: str = "Tester",
    prefix: str = "user",
) -> tuple[int, str]:
    email = _email(prefix)
    user_id = await seed_pedido_user(email=email, roles=roles)
    if nombre != "Pedido" or apellido != "Tester":
        async with UnitOfWork() as uow:
            user = await uow.usuarios.get_by_id(user_id, incluir_eliminados=True)
            assert user is not None
            await uow.usuarios.update(user, {"nombre": nombre, "apellido": apellido})
    return user_id, email


@pytest.mark.asyncio
async def test_owner_client_reads_full_order_detail(client):
    await seed_catalogs()
    owner_id, owner_email = await _seed_user(prefix="owner", nombre="Ada", apellido="Lovelace")
    product = await create_product("Milanesa", precio="100.00", stock=20)
    pedido = await create_order(
        owner_id,
        items=((product.id, 2),),
        notas="Tocar timbre",
        forma_pago_codigo="EFECTIVO",
    )

    response = await client.get(
        _detail_url(pedido.id),
        headers=auth_headers(owner_id, owner_email, roles=("CLIENT",)),
    )

    assert response.status_code == 200
    body = response.json()
    assert set(body) == DETAIL_FIELDS
    assert body["id"] == pedido.id
    assert body["estado_codigo"] == "PENDIENTE"
    assert body["forma_pago_codigo"] == "EFECTIVO"
    assert body["notas"] == "Tocar timbre"
    assert set(body["cliente"]) == CLIENTE_FIELDS
    assert body["cliente"] == {
        "id": owner_id,
        "nombre": "Ada",
        "apellido": "Lovelace",
        "email": owner_email,
    }
    assert set(body["direccion_snapshot"]) == ADDRESS_SNAPSHOT_FIELDS
    assert body["direccion_snapshot"]["direccion_id"] == 1
    assert body["direccion_snapshot"]["calle"] == "Av. Siempre Viva"
    assert len(body["items"]) == 1
    item = body["items"][0]
    assert set(item) == ITEM_FIELDS
    assert item["producto_id"] == product.id
    assert item["nombre_snapshot"] == "Milanesa"
    assert item["precio_snapshot"] == 100.0
    assert item["cantidad"] == 2
    assert item["personalizacion"] == []
    assert item["exclusiones"] == []
    assert item["nota"] is None
    assert item["subtotal"] == 200.0
    assert body["subtotal"] == 200.0
    assert body["costo_envio"] == 50.0
    assert body["total"] == 250.0
    assert body["created_at"]
    assert body["updated_at"]
    assert len(body["historial"]) == 1
    assert body["historial"][0]["estado_desde"] is None
    assert body["historial"][0]["estado_nuevo"] == "PENDIENTE"
    assert body["historial"][0]["actor"] == "Ada Lovelace"
    assert not {"pago", "pagos", "estado_pago", "payment_status"} & set(body)


@pytest.mark.asyncio
async def test_detail_authorization_matrix(client):
    await seed_catalogs()
    owner_id, owner_email = await _seed_user(prefix="owner")
    other_id, other_email = await _seed_user(prefix="other")
    manager_id, manager_email = await _seed_user(roles=("PEDIDOS",), prefix="mgr")
    admin_id, admin_email = await _seed_user(roles=("ADMIN",), prefix="admin")
    stock_id, stock_email = await _seed_user(roles=("STOCK",), prefix="stock")
    product = await create_product("Milanesa", precio="100.00", stock=20)
    pedido = await create_order(owner_id, items=((product.id, 1),))

    other = await client.get(
        _detail_url(pedido.id),
        headers=auth_headers(other_id, other_email, roles=("CLIENT",)),
    )
    assert other.status_code == 403
    assert "id" not in other.json()

    for user_id, email, role in (
        (manager_id, manager_email, "PEDIDOS"),
        (admin_id, admin_email, "ADMIN"),
    ):
        response = await client.get(
            _detail_url(pedido.id),
            headers=auth_headers(user_id, email, roles=(role,)),
        )
        assert response.status_code == 200
        assert response.json()["id"] == pedido.id

    stock = await client.get(
        _detail_url(pedido.id),
        headers=auth_headers(stock_id, stock_email, roles=("STOCK",)),
    )
    assert stock.status_code == 403

    unauthenticated = await client.get(_detail_url(pedido.id))
    assert unauthenticated.status_code == 401

    unknown = await client.get(
        _detail_url(999999),
        headers=auth_headers(owner_id, owner_email, roles=("CLIENT",)),
    )
    assert unknown.status_code == 404
    assert unknown.json()["status"] == 404
    assert unknown.json()["type"] == "urn:foodstore:error:not-found"


@pytest.mark.asyncio
async def test_detail_snapshots_survive_product_rename_reprice_and_soft_delete(client):
    await seed_catalogs()
    owner_id, owner_email = await _seed_user(prefix="owner")
    product = await create_product("Milanesa original", precio="100.00", stock=20)
    pedido = await create_order(owner_id, items=((product.id, 2),))

    async with UnitOfWork() as uow:
        current = await uow.productos.get_by_id(product.id, incluir_eliminados=True)
        assert current is not None
        await uow.productos.update(current, {"nombre": "Milanesa nueva", "precio_base": Decimal("999.00")})
        await uow.productos.soft_delete(current)

    response = await client.get(
        _detail_url(pedido.id),
        headers=auth_headers(owner_id, owner_email, roles=("CLIENT",)),
    )

    assert response.status_code == 200
    body = response.json()
    item = body["items"][0]
    assert item["nombre_snapshot"] == "Milanesa original"
    assert item["precio_snapshot"] == 100.0
    assert item["subtotal"] == 200.0
    assert body["subtotal"] == 200.0
    assert body["total"] == 250.0


@pytest.mark.asyncio
async def test_detail_resolves_exclusion_names_including_soft_deleted_ingredient(client):
    await seed_catalogs()
    owner_id, owner_email = await _seed_user(prefix="owner")
    queso = await create_ingredient("Queso")
    cebolla = await create_ingredient("Cebolla")
    product = await create_product(
        "Hamburguesa",
        precio="150.00",
        stock=10,
        ingredientes=((queso.id, True), (cebolla.id, True)),
    )
    pedido = await create_order(owner_id, items=((product.id, 1),))

    async with UnitOfWork() as uow:
        lines = await uow.detalles_pedido.list_by_pedido(pedido.id)
        assert len(lines) == 1
        await uow.detalles_pedido.update(
            lines[0],
            {"personalizacion": [cebolla.id, queso.id], "nota": "Sin ambas"},
        )
        deleted = await uow.ingredientes.get_by_id(cebolla.id, incluir_eliminados=True)
        assert deleted is not None
        await uow.ingredientes.soft_delete(deleted)

    response = await client.get(
        _detail_url(pedido.id),
        headers=auth_headers(owner_id, owner_email, roles=("CLIENT",)),
    )

    assert response.status_code == 200
    item = response.json()["items"][0]
    assert item["personalizacion"] == [cebolla.id, queso.id]
    assert item["nota"] == "Sin ambas"
    assert item["exclusiones"] == [
        {"ingrediente_id": cebolla.id, "nombre": "Cebolla"},
        {"ingrediente_id": queso.id, "nombre": "Queso"},
    ]


@pytest.mark.asyncio
async def test_detail_address_snapshot_survives_address_edit_and_delete(client):
    await seed_catalogs()
    owner_id, owner_email = await _seed_user(prefix="owner")
    address = await create_address(
        owner_id,
        calle="Calle Original",
        numero="123",
        piso_departamento="4A",
        ciudad="Rosario",
        codigo_postal="2000",
    )
    pedido = await create_order(owner_id)
    snapshot = {
        "direccion_id": address.id,
        "calle": address.calle,
        "numero": address.numero,
        "piso_departamento": address.piso_departamento,
        "ciudad": address.ciudad,
        "codigo_postal": address.codigo_postal,
    }
    async with UnitOfWork() as uow:
        current = await uow.pedidos.get_by_id(pedido.id)
        assert current is not None
        await uow.pedidos.update(current, {"direccion_id": address.id, "direccion_snapshot": snapshot})

    async with UnitOfWork() as uow:
        current_address = await uow.direcciones.get_by_id(address.id)
        assert current_address is not None
        await uow.direcciones.update(
            current_address,
            {"calle": "Calle Editada", "numero": "999", "ciudad": "Córdoba"},
        )

    headers = auth_headers(owner_id, owner_email, roles=("CLIENT",))
    after_edit = await client.get(_detail_url(pedido.id), headers=headers)
    assert after_edit.status_code == 200
    assert after_edit.json()["direccion_snapshot"] == snapshot

    async with UnitOfWork() as uow:
        current_address = await uow.direcciones.get_by_id(address.id)
        assert current_address is not None
        await uow.direcciones.hard_delete(current_address)

    after_delete = await client.get(_detail_url(pedido.id), headers=headers)
    assert after_delete.status_code == 200
    assert after_delete.json()["direccion_snapshot"] == snapshot


@pytest.mark.asyncio
async def test_detail_subtotals_and_totals_come_from_snapshots(client):
    await seed_catalogs()
    owner_id, owner_email = await _seed_user(prefix="owner")
    first = await create_product("Empanada", precio="25.50", stock=20)
    second = await create_product("Gaseosa", precio="10.25", stock=20)
    pedido = await create_order(
        owner_id,
        items=((first.id, 3), (second.id, 2)),
        forma_pago_codigo="TRANSFERENCIA",
    )

    async with UnitOfWork() as uow:
        current = await uow.productos.get_by_id(first.id)
        assert current is not None
        await uow.productos.update(current, {"precio_base": Decimal("999.99")})

    response = await client.get(
        _detail_url(pedido.id),
        headers=auth_headers(owner_id, owner_email, roles=("CLIENT",)),
    )

    assert response.status_code == 200
    body = response.json()
    assert [item["subtotal"] for item in body["items"]] == [76.5, 20.5]
    assert body["subtotal"] == 97.0
    assert body["costo_envio"] == 50.0
    assert body["total"] == 147.0


@pytest.mark.asyncio
async def test_detail_includes_soft_deleted_client_data(client):
    await seed_catalogs()
    owner_id, owner_email = await _seed_user(prefix="owner", nombre="Grace", apellido="Hopper")
    manager_id, manager_email = await _seed_user(roles=("PEDIDOS",), prefix="mgr")
    pedido = await create_order(owner_id)

    async with UnitOfWork() as uow:
        owner = await uow.usuarios.get_by_id(owner_id, incluir_eliminados=True)
        assert owner is not None
        await uow.usuarios.soft_delete(owner)

    response = await client.get(
        _detail_url(pedido.id),
        headers=auth_headers(manager_id, manager_email, roles=("PEDIDOS",)),
    )

    assert response.status_code == 200
    assert response.json()["cliente"] == {
        "id": owner_id,
        "nombre": "Grace",
        "apellido": "Hopper",
        "email": owner_email,
    }


@pytest.mark.asyncio
async def test_detail_history_is_chronological_with_actor_system_and_motive(client):
    await seed_catalogs()
    owner_id, owner_email = await _seed_user(prefix="owner")
    manager_id, manager_email = await _seed_user(roles=("PEDIDOS",), prefix="mgr", nombre="Grace", apellido="Hopper")
    pedido = await create_order(owner_id)
    await append_transition(pedido.id, "CONFIRMADO", usuario_id=None)
    await append_transition(pedido.id, "EN_PREP", usuario_id=manager_id, motivo="A cocina")

    response = await client.get(
        _detail_url(pedido.id),
        headers=auth_headers(owner_id, owner_email, roles=("CLIENT",)),
    )

    assert response.status_code == 200
    history = response.json()["historial"]
    assert [(entry["estado_desde"], entry["estado_nuevo"]) for entry in history] == [
        (None, "PENDIENTE"),
        ("PENDIENTE", "CONFIRMADO"),
        ("CONFIRMADO", "EN_PREP"),
    ]
    assert [entry["actor"] for entry in history] == ["Pedido Tester", "SISTEMA", "Grace Hopper"]
    assert [entry["usuario_id"] for entry in history] == [owner_id, None, manager_id]
    assert [entry["motivo"] for entry in history] == [None, None, "A cocina"]
    timestamps = [entry["created_at"] for entry in history]
    assert timestamps == sorted(timestamps)
    assert all(entry["pedido_id"] == pedido.id for entry in history)
    assert manager_email
