from __future__ import annotations

from decimal import Decimal

import pytest

from app.core.uow import UnitOfWork
from app.modules.pagos.model import FormaPago
from app.modules.pedidos.model import EstadoPedido, Pedido
from tests.modules.admin.conftest import ADMIN_BASE, auth_headers
from tests.modules.admin.helpers import (
    seed_admin_user,
    seed_all_roles,
    stored_roles,
    stored_user,
)


async def _login(client, email: str, password: str = "Secret123") -> tuple[str, str]:
    response = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
    )
    assert response.status_code == 200
    return response.json()["access_token"], response.cookies["refresh_token"]


@pytest.mark.asyncio
async def test_deactivation_returns_inactive_user_and_revokes_refresh_tokens(client):
    await seed_all_roles()
    admin_id = await seed_admin_user(email="admin@example.com")
    target_id = await seed_admin_user(email="target@example.com", roles=("CLIENT",))
    _, target_refresh = await _login(client, "target@example.com")

    response = await client.patch(
        f"{ADMIN_BASE}/{target_id}/estado",
        headers=auth_headers(admin_id, "admin@example.com"),
        json={"activo": False},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["id"] == target_id
    assert body["activo"] is False
    assert body["roles"] == ["CLIENT"]
    assert "created_at" in body
    assert "password_hash" not in body
    stored = await stored_user(target_id)
    assert stored.activo is False

    client.cookies.clear()
    client.cookies.set("refresh_token", target_refresh, path="/api/v1/auth")
    refreshed = await client.post("/api/v1/auth/refresh")
    assert refreshed.status_code == 401

    repeated = await client.patch(
        f"{ADMIN_BASE}/{target_id}/estado",
        headers=auth_headers(admin_id, "admin@example.com"),
        json={"activo": False},
    )
    assert repeated.status_code == 200
    assert repeated.json()["activo"] is False


@pytest.mark.asyncio
async def test_reactivation_allows_login_without_restoring_revoked_tokens(client):
    await seed_all_roles()
    admin_id = await seed_admin_user(email="admin@example.com")
    target_id = await seed_admin_user(email="target@example.com", roles=("CLIENT",))
    _, old_refresh_token = await _login(client, "target@example.com")

    deactivated = await client.patch(
        f"{ADMIN_BASE}/{target_id}/estado",
        headers=auth_headers(admin_id, "admin@example.com"),
        json={"activo": False},
    )
    assert deactivated.status_code == 200

    reactivated = await client.patch(
        f"{ADMIN_BASE}/{target_id}/estado",
        headers=auth_headers(admin_id, "admin@example.com"),
        json={"activo": True},
    )

    assert reactivated.status_code == 200
    body = reactivated.json()
    assert body["activo"] is True
    assert body["roles"] == ["CLIENT"]

    client.cookies.clear()
    client.cookies.set("refresh_token", old_refresh_token, path="/api/v1/auth")
    old_refresh = await client.post("/api/v1/auth/refresh")
    assert old_refresh.status_code == 401

    new_access, new_refresh = await _login(client, "target@example.com")
    assert new_access
    assert new_refresh != old_refresh_token
    me_response = await client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {new_access}"},
    )
    assert me_response.status_code == 200
    assert me_response.json()["roles"] == ["CLIENT"]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "payload, expected_field",
    [
        ({}, "body.activo"),
        ({"activo": "false"}, "body.activo"),
        ({"activo": "true"}, "body.activo"),
        ({"activo": 0}, "body.activo"),
        ({"activo": 1}, "body.activo"),
        ({"activo": None}, "body.activo"),
        ({"activo": True, "extra": "x"}, "body.extra"),
    ],
)
async def test_status_rejects_invalid_body_with_400(client, payload, expected_field):
    await seed_all_roles()
    admin_id = await seed_admin_user(email="admin@example.com")
    target_id = await seed_admin_user(email="target@example.com", roles=("CLIENT",))

    response = await client.patch(
        f"{ADMIN_BASE}/{target_id}/estado",
        headers=auth_headers(admin_id, "admin@example.com"),
        json=payload,
    )

    assert response.status_code == 400
    assert response.headers["content-type"].startswith("application/problem+json")
    body = response.json()
    assert expected_field in {error["field"] for error in body["errors"]}
    stored = await stored_user(target_id)
    assert stored.activo is True


@pytest.mark.asyncio
async def test_status_returns_404_for_unknown_or_soft_deleted_user(client):
    await seed_all_roles()
    admin_id = await seed_admin_user(email="admin@example.com")
    deleted_id = await seed_admin_user(email="deleted@example.com", deleted=True, roles=("CLIENT",))

    unknown = await client.patch(
        f"{ADMIN_BASE}/999999/estado",
        headers=auth_headers(admin_id, "admin@example.com"),
        json={"activo": False},
    )
    deleted = await client.patch(
        f"{ADMIN_BASE}/{deleted_id}/estado",
        headers=auth_headers(admin_id, "admin@example.com"),
        json={"activo": False},
    )

    assert unknown.status_code == 404
    assert unknown.headers["content-type"].startswith("application/problem+json")
    assert deleted.status_code == 404
    stored = await stored_user(deleted_id)
    assert stored.activo is True


@pytest.mark.asyncio
async def test_status_requires_auth_and_admin_role(client):
    await seed_all_roles()
    admin_id = await seed_admin_user(email="admin@example.com")
    client_id = await seed_admin_user(email="client@example.com", roles=("CLIENT",))
    stock_id = await seed_admin_user(email="stock@example.com", roles=("STOCK",))
    pedidos_id = await seed_admin_user(email="pedidos@example.com", roles=("PEDIDOS",))
    target_id = await seed_admin_user(email="target@example.com", roles=("CLIENT",))

    anonymous = await client.patch(
        f"{ADMIN_BASE}/{target_id}/estado",
        json={"activo": False},
    )
    responses = [
        await client.patch(
            f"{ADMIN_BASE}/{target_id}/estado",
            headers=auth_headers(user_id, email, roles=(role,)),
            json={"activo": False},
        )
        for user_id, email, role in [
            (client_id, "client@example.com", "CLIENT"),
            (stock_id, "stock@example.com", "STOCK"),
            (pedidos_id, "pedidos@example.com", "PEDIDOS"),
        ]
    ]

    assert anonymous.status_code == 401
    assert [response.status_code for response in responses] == [403, 403, 403]
    stored = await stored_user(target_id)
    assert stored.activo is True
    assert await stored_roles(target_id) == ["CLIENT"]


@pytest.mark.asyncio
async def test_deactivation_preserves_historical_orders(client):
    await seed_all_roles()
    admin_id = await seed_admin_user(email="admin@example.com")
    target_id = await seed_admin_user(email="target@example.com", roles=("CLIENT",))

    async with UnitOfWork() as uow:
        await uow.estados_pedido.create(
            EstadoPedido(codigo="PENDIENTE", descripcion="Pendiente", orden=1)
        )
        await uow.formas_pago.create(FormaPago(codigo="EFECTIVO", descripcion="Efectivo"))
        pedido = await uow.pedidos.create(
            Pedido(
                usuario_id=target_id,
                estado_codigo="PENDIENTE",
                forma_pago_codigo="EFECTIVO",
                direccion_snapshot={"calle": "Av. Siempre Viva", "numero": "742"},
                notas="Historial intacto",
                total=Decimal("150.00"),
                costo_envio=Decimal("50.00"),
            )
        )
        pedido_id = pedido.id

    response = await client.patch(
        f"{ADMIN_BASE}/{target_id}/estado",
        headers=auth_headers(admin_id, "admin@example.com"),
        json={"activo": False},
    )

    assert response.status_code == 200
    user = await stored_user(target_id)
    assert user is not None
    assert user.activo is False
    assert user.deleted_at is None
    async with UnitOfWork() as uow:
        stored_pedido = await uow.pedidos.get_by_id(pedido_id)
    assert stored_pedido is not None
    assert stored_pedido.usuario_id == target_id
    assert stored_pedido.estado_codigo == "PENDIENTE"
    assert stored_pedido.total == Decimal("150.00")
    assert stored_pedido.costo_envio == Decimal("50.00")
    assert stored_pedido.notas == "Historial intacto"
