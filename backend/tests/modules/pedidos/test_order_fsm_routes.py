from __future__ import annotations

import uuid

import pytest

from app.core.uow import UnitOfWork
from app.modules.productos.repository import ProductoRepository
from tests.modules.pedidos.conftest import (
    PEDIDOS_BASE,
    auth_headers,
    create_order,
    create_product,
    seed_catalogs,
    seed_pedido_user,
)


def _email(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}@example.com"


def _estado_url(pedido_id: int) -> str:
    return f"{PEDIDOS_BASE}/{pedido_id}/estado"


async def _seed_user(*roles: str, prefix: str = "user") -> tuple[str, int]:
    email = _email(prefix)
    user_id = await seed_pedido_user(email=email, roles=tuple(roles))
    return email, user_id


async def _state_snapshot(pedido_id: int) -> tuple[str, int]:
    async with UnitOfWork() as uow:
        pedido = await uow.pedidos.get_by_id(pedido_id)
        history = await uow.historial_estados_pedido.list_by_pedido(pedido_id)
    return pedido.estado_codigo, len(history)


@pytest.mark.asyncio
async def test_patch_estado_advances_and_returns_updated_order(client):
    await seed_catalogs()
    email, user_id = await _seed_user("PEDIDOS", prefix="mgr")
    product = await create_product("Milanesa", precio="100.00", stock=10)
    pedido = await create_order(
        user_id,
        items=((product.id, 2),),
        estado="CONFIRMADO",
    )

    response = await client.patch(
        _estado_url(pedido.id),
        headers=auth_headers(user_id, email, roles=("PEDIDOS",)),
        json={"nuevo_estado": "EN_PREP"},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["id"] == pedido.id
    assert body["estado_codigo"] == "EN_PREP"
    assert body["total"] == 250.0
    assert body["created_at"]
    assert body["updated_at"]
    assert await _state_snapshot(pedido.id) == ("EN_PREP", 2)

    for estado in ("EN_CAMINO", "ENTREGADO"):
        next_response = await client.patch(
            _estado_url(pedido.id),
            headers=auth_headers(user_id, email, roles=("PEDIDOS",)),
            json={"nuevo_estado": estado},
        )
        assert next_response.status_code == 200
        assert next_response.json()["estado_codigo"] == estado

    assert await _state_snapshot(pedido.id) == ("ENTREGADO", 4)


@pytest.mark.asyncio
async def test_patch_estado_cancels_pending_order_for_owner_client(client):
    await seed_catalogs()
    email, owner_id = await _seed_user("CLIENT", prefix="owner")
    product = await create_product("Milanesa", precio="100.00", stock=10)
    pedido = await create_order(owner_id, items=((product.id, 2),))

    response = await client.patch(
        _estado_url(pedido.id),
        headers=auth_headers(owner_id, email, roles=("CLIENT",)),
        json={"nuevo_estado": "CANCELADO", "motivo": "  Cliente desistió  "},
    )

    assert response.status_code == 200
    assert response.json()["estado_codigo"] == "CANCELADO"
    async with UnitOfWork() as uow:
        history = await uow.historial_estados_pedido.list_by_pedido(pedido.id)
    assert history[-1].estado_nuevo == "CANCELADO"
    assert history[-1].motivo == "Cliente desistió"
    assert history[-1].usuario_id == owner_id


@pytest.mark.asyncio
@pytest.mark.parametrize("motivo", [None, "", "   "])
async def test_patch_estado_requires_motive_to_cancel(client, motivo):
    await seed_catalogs()
    email, owner_id = await _seed_user("CLIENT", prefix="owner")
    pedido = await create_order(owner_id)
    before = await _state_snapshot(pedido.id)
    payload = {"nuevo_estado": "CANCELADO"}
    if motivo is not None:
        payload["motivo"] = motivo

    response = await client.patch(
        _estado_url(pedido.id),
        headers=auth_headers(owner_id, email, roles=("CLIENT",)),
        json=payload,
    )

    assert response.status_code == 400
    assert response.headers["content-type"].startswith("application/problem+json")
    body = response.json()
    assert body["type"] == "urn:foodstore:error:validation"
    assert any(err["field"] == "motivo" for err in body["errors"])
    assert await _state_snapshot(pedido.id) == before


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("payload", "expected_field"),
    [
        ({"nuevo_estado": "EN_PREP", "extra": True}, "extra"),
        ({"nuevo_estado": "DESCONOCIDO"}, "nuevo_estado"),
        ({}, "nuevo_estado"),
        ({"nuevo_estado": "CANCELADO", "motivo": "x" * 501}, "motivo"),
    ],
)
async def test_patch_estado_invalid_payload_returns_400(client, payload, expected_field):
    await seed_catalogs()
    email, user_id = await _seed_user("PEDIDOS", prefix="mgr")
    pedido = await create_order(user_id, estado="CONFIRMADO")
    before = await _state_snapshot(pedido.id)

    response = await client.patch(
        _estado_url(pedido.id),
        headers=auth_headers(user_id, email, roles=("PEDIDOS",)),
        json=payload,
    )

    assert response.status_code == 400
    assert response.headers["content-type"].startswith("application/problem+json")
    body = response.json()
    assert body["status"] == 400
    assert body["type"] == "urn:foodstore:error:validation"
    assert any(expected_field in err["field"] for err in body["errors"])
    assert await _state_snapshot(pedido.id) == before


@pytest.mark.asyncio
async def test_patch_estado_requires_authentication(client):
    await seed_catalogs()
    _, owner_id = await _seed_user("CLIENT", prefix="owner")
    pedido = await create_order(owner_id)
    before = await _state_snapshot(pedido.id)

    response = await client.patch(
        _estado_url(pedido.id),
        json={"nuevo_estado": "CANCELADO", "motivo": "Sin sesión"},
    )

    assert response.status_code == 401
    assert response.headers["content-type"].startswith("application/problem+json")
    assert response.json()["type"] == "urn:foodstore:error:unauthorized"
    assert await _state_snapshot(pedido.id) == before


@pytest.mark.asyncio
async def test_patch_estado_forbidden_for_stock_role(client):
    await seed_catalogs()
    email, user_id = await _seed_user("STOCK", prefix="stock")
    pedido = await create_order(user_id, estado="CONFIRMADO")
    before = await _state_snapshot(pedido.id)

    response = await client.patch(
        _estado_url(pedido.id),
        headers=auth_headers(user_id, email, roles=("STOCK",)),
        json={"nuevo_estado": "EN_PREP"},
    )

    assert response.status_code == 403
    assert response.json()["type"] == "urn:foodstore:error:forbidden"
    assert await _state_snapshot(pedido.id) == before


@pytest.mark.asyncio
async def test_patch_estado_unknown_order_returns_404(client):
    await seed_catalogs()
    email, user_id = await _seed_user("PEDIDOS", prefix="mgr")

    response = await client.patch(
        _estado_url(999_999),
        headers=auth_headers(user_id, email, roles=("PEDIDOS",)),
        json={"nuevo_estado": "EN_PREP"},
    )

    assert response.status_code == 404
    assert response.json()["type"] == "urn:foodstore:error:not-found"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("estado_inicial", "payload"),
    [
        ("PENDIENTE", {"nuevo_estado": "EN_PREP"}),
        ("CONFIRMADO", {"nuevo_estado": "PENDIENTE"}),
        ("ENTREGADO", {"nuevo_estado": "CANCELADO", "motivo": "Tarde"}),
        ("CANCELADO", {"nuevo_estado": "EN_PREP"}),
        ("EN_CAMINO", {"nuevo_estado": "CANCELADO", "motivo": "Tarde"}),
    ],
)
async def test_patch_estado_invalid_or_terminal_transition_returns_409(
    client, estado_inicial, payload
):
    await seed_catalogs()
    email, user_id = await _seed_user("PEDIDOS", prefix="mgr")
    pedido = await create_order(user_id, estado=estado_inicial)
    before = await _state_snapshot(pedido.id)

    response = await client.patch(
        _estado_url(pedido.id),
        headers=auth_headers(user_id, email, roles=("PEDIDOS",)),
        json=payload,
    )

    assert response.status_code == 409
    assert response.json()["type"] == "urn:foodstore:error:conflict"
    assert await _state_snapshot(pedido.id) == before


@pytest.mark.asyncio
@pytest.mark.parametrize("role", ["PEDIDOS", "ADMIN"])
async def test_patch_estado_manual_confirmation_mercadopago_returns_409(client, role):
    await seed_catalogs()
    _, owner_id = await _seed_user("CLIENT", prefix="owner")
    email, user_id = await _seed_user(role, prefix="actor")
    pedido = await create_order(owner_id, forma_pago_codigo="MERCADOPAGO")
    before = await _state_snapshot(pedido.id)

    response = await client.patch(
        _estado_url(pedido.id),
        headers=auth_headers(user_id, email, roles=(role,)),
        json={"nuevo_estado": "CONFIRMADO"},
    )

    assert response.status_code == 409
    assert response.json()["type"] == "urn:foodstore:error:conflict"
    assert await _state_snapshot(pedido.id) == before


@pytest.mark.asyncio
@pytest.mark.parametrize("forma_pago", ["EFECTIVO", "TRANSFERENCIA"])
@pytest.mark.parametrize("role", ["PEDIDOS", "ADMIN"])
async def test_patch_estado_manual_confirmation_non_mercadopago_allowed_for_managers(
    client, forma_pago, role
):
    await seed_catalogs()
    _, owner_id = await _seed_user("CLIENT", prefix="owner")
    email, user_id = await _seed_user(role, prefix="actor")
    product = await create_product("Milanesa", precio="100.00", stock=10)
    pedido = await create_order(owner_id, items=((product.id, 3),), forma_pago_codigo=forma_pago)

    response = await client.patch(
        _estado_url(pedido.id),
        headers=auth_headers(user_id, email, roles=(role,)),
        json={"nuevo_estado": "CONFIRMADO"},
    )

    assert response.status_code == 200
    assert response.json()["estado_codigo"] == "CONFIRMADO"
    async with UnitOfWork() as uow:
        stored_product = await uow.productos.get_by_id(product.id)
        history = await uow.historial_estados_pedido.list_by_pedido(pedido.id)
    assert stored_product.stock_cantidad == 7
    assert history[-1].estado_nuevo == "CONFIRMADO"
    assert history[-1].usuario_id == user_id


@pytest.mark.asyncio
@pytest.mark.parametrize("forma_pago", ["EFECTIVO", "TRANSFERENCIA", "MERCADOPAGO"])
async def test_patch_estado_client_cannot_confirm_own_order(client, forma_pago):
    await seed_catalogs()
    owner_email, owner_id = await _seed_user("CLIENT", prefix="owner")
    pedido = await create_order(owner_id, forma_pago_codigo=forma_pago)
    before = await _state_snapshot(pedido.id)

    response = await client.patch(
        _estado_url(pedido.id),
        headers=auth_headers(owner_id, owner_email, roles=("CLIENT",)),
        json={"nuevo_estado": "CONFIRMADO"},
    )

    expected = 409 if forma_pago == "MERCADOPAGO" else 403
    assert response.status_code == expected
    assert await _state_snapshot(pedido.id) == before


@pytest.mark.asyncio
@pytest.mark.parametrize("estado_actual", ["PENDIENTE", "CONFIRMADO", "EN_PREP", "ENTREGADO", "CANCELADO"])
async def test_patch_estado_foreign_client_always_gets_403_without_state_oracle(client, estado_actual):
    await seed_catalogs()
    _, owner_id = await _seed_user("CLIENT", prefix="owner")
    other_email, other_id = await _seed_user("CLIENT", prefix="other")
    pedido = await create_order(owner_id, estado=estado_actual)
    before = await _state_snapshot(pedido.id)

    response = await client.patch(
        _estado_url(pedido.id),
        headers=auth_headers(other_id, other_email, roles=("CLIENT",)),
        json={"nuevo_estado": "ENTREGADO"},
    )

    assert response.status_code == 403
    assert response.json()["type"] == "urn:foodstore:error:forbidden"
    detail = response.json()["detail"]
    for state_name in ("PENDIENTE", "CONFIRMADO", "EN_PREP", "EN_CAMINO", "ENTREGADO", "CANCELADO"):
        assert state_name not in detail
    assert await _state_snapshot(pedido.id) == before


@pytest.mark.asyncio
async def test_patch_estado_stock_conflict_during_restore_returns_409(client, monkeypatch):
    await seed_catalogs()
    email, user_id = await _seed_user("PEDIDOS", prefix="mgr")
    product = await create_product("Milanesa", stock=10)
    pedido = await create_order(user_id, items=((product.id, 2),), estado="CONFIRMADO")
    before = await _state_snapshot(pedido.id)

    async def failing_restore(self, producto_id, delta):
        return None

    monkeypatch.setattr(ProductoRepository, "adjust_stock_for_order", failing_restore)

    response = await client.patch(
        _estado_url(pedido.id),
        headers=auth_headers(user_id, email, roles=("PEDIDOS",)),
        json={"nuevo_estado": "CANCELADO", "motivo": "Sin stock para restaurar"},
    )

    assert response.status_code == 409
    assert response.json()["type"] == "urn:foodstore:error:conflict"
    assert await _state_snapshot(pedido.id) == before


@pytest.mark.asyncio
async def test_patch_estado_pedidos_cannot_cancel_en_prep_but_admin_can(client):
    await seed_catalogs()
    manager_email, manager_id = await _seed_user("PEDIDOS", prefix="mgr")
    admin_email, admin_id = await _seed_user("ADMIN", prefix="admin")
    owner_id = (await _seed_user("CLIENT", prefix="owner"))[1]
    pedido = await create_order(owner_id, estado="EN_PREP")
    before = await _state_snapshot(pedido.id)

    forbidden = await client.patch(
        _estado_url(pedido.id),
        headers=auth_headers(manager_id, manager_email, roles=("PEDIDOS",)),
        json={"nuevo_estado": "CANCELADO", "motivo": "Problema en cocina"},
    )

    assert forbidden.status_code == 403
    assert forbidden.json()["type"] == "urn:foodstore:error:forbidden"
    assert await _state_snapshot(pedido.id) == before

    allowed = await client.patch(
        _estado_url(pedido.id),
        headers=auth_headers(admin_id, admin_email, roles=("ADMIN",)),
        json={"nuevo_estado": "CANCELADO", "motivo": "Problema en cocina"},
    )

    assert allowed.status_code == 200
    assert allowed.json()["estado_codigo"] == "CANCELADO"


@pytest.mark.asyncio
async def test_patch_estado_client_ownership_rules(client):
    await seed_catalogs()
    owner_email, owner_id = await _seed_user("CLIENT", prefix="owner")
    other_email, other_id = await _seed_user("CLIENT", prefix="other")

    pending = await create_order(owner_id)
    before = await _state_snapshot(pending.id)

    forbidden_other = await client.patch(
        _estado_url(pending.id),
        headers=auth_headers(other_id, other_email, roles=("CLIENT",)),
        json={"nuevo_estado": "CANCELADO", "motivo": "No es mío"},
    )
    assert forbidden_other.status_code == 403
    assert await _state_snapshot(pending.id) == before

    confirmed = await create_order(owner_id, estado="CONFIRMADO")
    before_advance = await _state_snapshot(confirmed.id)
    forbidden_advance = await client.patch(
        _estado_url(confirmed.id),
        headers=auth_headers(owner_id, owner_email, roles=("CLIENT",)),
        json={"nuevo_estado": "EN_PREP"},
    )
    assert forbidden_advance.status_code == 403
    assert await _state_snapshot(confirmed.id) == before_advance

    allowed_owner = await client.patch(
        _estado_url(pending.id),
        headers=auth_headers(owner_id, owner_email, roles=("CLIENT",)),
        json={"nuevo_estado": "CANCELADO", "motivo": "Ya no lo quiero"},
    )
    assert allowed_owner.status_code == 200
    assert allowed_owner.json()["estado_codigo"] == "CANCELADO"


@pytest.mark.asyncio
async def test_patch_estado_admin_parity_on_management_transitions(client):
    await seed_catalogs()
    admin_email, admin_id = await _seed_user("ADMIN", prefix="admin")
    owner_id = (await _seed_user("CLIENT", prefix="owner"))[1]

    confirmed = await create_order(owner_id, estado="CONFIRMADO")
    advance = await client.patch(
        _estado_url(confirmed.id),
        headers=auth_headers(admin_id, admin_email, roles=("ADMIN",)),
        json={"nuevo_estado": "EN_PREP"},
    )
    assert advance.status_code == 200
    assert advance.json()["estado_codigo"] == "EN_PREP"

    to_cancel = await create_order(owner_id, estado="CONFIRMADO")
    cancel = await client.patch(
        _estado_url(to_cancel.id),
        headers=auth_headers(admin_id, admin_email, roles=("ADMIN",)),
        json={"nuevo_estado": "CANCELADO", "motivo": "Cancelación administrativa"},
    )
    assert cancel.status_code == 200
    assert cancel.json()["estado_codigo"] == "CANCELADO"
