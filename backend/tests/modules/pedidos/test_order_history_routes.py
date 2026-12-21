from __future__ import annotations

import uuid

import pytest

from app.core.uow import UnitOfWork
from app.modules.pedidos.service import avanzar_estado
from tests.modules.pedidos.conftest import (
    PEDIDOS_BASE,
    auth_headers,
    create_order,
    create_product,
    seed_catalogs,
    seed_pedido_user,
)

HISTORY_FIELDS = {
    "id",
    "pedido_id",
    "estado_desde",
    "estado_nuevo",
    "usuario_id",
    "actor",
    "motivo",
    "created_at",
}


def _email(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}@example.com"


def _history_url(pedido_id: int) -> str:
    return f"{PEDIDOS_BASE}/{pedido_id}/historial"


async def _seed_user(*roles: str, prefix: str = "user") -> tuple[str, int]:
    email = _email(prefix)
    user_id = await seed_pedido_user(email=email, roles=tuple(roles))
    return email, user_id


@pytest.mark.asyncio
async def test_get_historial_returns_chronological_entries_with_system_actor(client):
    await seed_catalogs()
    owner_email, owner_id = await _seed_user("CLIENT", prefix="owner")
    manager_email, manager_id = await _seed_user("PEDIDOS", prefix="mgr")
    async with UnitOfWork() as uow:
        manager_user = await uow.usuarios.get_by_id(manager_id)
        await uow.usuarios.update(manager_user, {"nombre": "Grace", "apellido": "Hopper"})
    product = await create_product("Milanesa", precio="100.00", stock=10)
    pedido = await create_order(owner_id, items=((product.id, 2),))

    async with UnitOfWork() as uow:
        await avanzar_estado(uow, pedido_id=pedido.id, nuevo_estado="CONFIRMADO", actor=None)

    advance = await client.patch(
        f"{PEDIDOS_BASE}/{pedido.id}/estado",
        headers=auth_headers(manager_id, manager_email, roles=("PEDIDOS",)),
        json={"nuevo_estado": "EN_PREP"},
    )
    assert advance.status_code == 200

    response = await client.get(
        _history_url(pedido.id),
        headers=auth_headers(manager_id, manager_email, roles=("PEDIDOS",)),
    )

    assert response.status_code == 200
    body = response.json()
    assert len(body) == 3
    assert [set(entry) for entry in body] == [HISTORY_FIELDS] * 3
    assert [(entry["estado_desde"], entry["estado_nuevo"]) for entry in body] == [
        (None, "PENDIENTE"),
        ("PENDIENTE", "CONFIRMADO"),
        ("CONFIRMADO", "EN_PREP"),
    ]
    assert [entry["actor"] for entry in body] == ["Pedido Tester", "SISTEMA", "Grace Hopper"]
    assert [entry["usuario_id"] for entry in body] == [owner_id, None, manager_id]
    assert all(entry["pedido_id"] == pedido.id for entry in body)
    assert all(entry["motivo"] is None for entry in body)
    assert all(entry["id"] > 0 for entry in body)
    assert all(entry["created_at"] for entry in body)
    timestamps = [entry["created_at"] for entry in body]
    assert timestamps == sorted(timestamps)
    assert owner_email


@pytest.mark.asyncio
async def test_get_historial_includes_cancellation_motive(client):
    await seed_catalogs()
    owner_email, owner_id = await _seed_user("CLIENT", prefix="owner")
    pedido = await create_order(owner_id)

    cancel = await client.patch(
        f"{PEDIDOS_BASE}/{pedido.id}/estado",
        headers=auth_headers(owner_id, owner_email, roles=("CLIENT",)),
        json={"nuevo_estado": "CANCELADO", "motivo": "Cliente desistió"},
    )
    assert cancel.status_code == 200

    response = await client.get(
        _history_url(pedido.id),
        headers=auth_headers(owner_id, owner_email, roles=("CLIENT",)),
    )

    assert response.status_code == 200
    body = response.json()
    assert len(body) == 2
    assert body[0]["estado_desde"] is None
    assert body[0]["estado_nuevo"] == "PENDIENTE"
    assert body[1]["estado_desde"] == "PENDIENTE"
    assert body[1]["estado_nuevo"] == "CANCELADO"
    assert body[1]["motivo"] == "Cliente desistió"
    assert body[1]["usuario_id"] == owner_id
    assert body[1]["actor"] == "Pedido Tester"


@pytest.mark.asyncio
async def test_get_historial_allows_owner_client_pedidos_and_admin(client):
    await seed_catalogs()
    owner_email, owner_id = await _seed_user("CLIENT", prefix="owner")
    manager_email, manager_id = await _seed_user("PEDIDOS", prefix="mgr")
    admin_email, admin_id = await _seed_user("ADMIN", prefix="admin")
    pedido = await create_order(owner_id)

    for user_id, email, roles in (
        (owner_id, owner_email, ("CLIENT",)),
        (manager_id, manager_email, ("PEDIDOS",)),
        (admin_id, admin_email, ("ADMIN",)),
    ):
        response = await client.get(
            _history_url(pedido.id),
            headers=auth_headers(user_id, email, roles=roles),
        )
        assert response.status_code == 200
        assert len(response.json()) == 1
        assert response.json()[0]["estado_nuevo"] == "PENDIENTE"


@pytest.mark.asyncio
async def test_get_historial_unknown_order_returns_404(client):
    await seed_catalogs()
    manager_email, manager_id = await _seed_user("PEDIDOS", prefix="mgr")

    response = await client.get(
        _history_url(999_999),
        headers=auth_headers(manager_id, manager_email, roles=("PEDIDOS",)),
    )

    assert response.status_code == 404
    assert response.json()["type"] == "urn:foodstore:error:not-found"


@pytest.mark.asyncio
async def test_get_historial_requires_authentication(client):
    await seed_catalogs()
    _, owner_id = await _seed_user("CLIENT", prefix="owner")
    pedido = await create_order(owner_id)

    response = await client.get(_history_url(pedido.id))

    assert response.status_code == 401
    assert response.json()["type"] == "urn:foodstore:error:unauthorized"


@pytest.mark.asyncio
async def test_get_historial_forbids_non_owner_client_and_stock_role(client):
    await seed_catalogs()
    _, owner_id = await _seed_user("CLIENT", prefix="owner")
    other_email, other_id = await _seed_user("CLIENT", prefix="other")
    stock_email, stock_id = await _seed_user("STOCK", prefix="stock")
    pedido = await create_order(owner_id)

    for user_id, email, roles in (
        (other_id, other_email, ("CLIENT",)),
        (stock_id, stock_email, ("STOCK",)),
    ):
        response = await client.get(
            _history_url(pedido.id),
            headers=auth_headers(user_id, email, roles=roles),
        )
        assert response.status_code == 403
        assert response.json()["type"] == "urn:foodstore:error:forbidden"
