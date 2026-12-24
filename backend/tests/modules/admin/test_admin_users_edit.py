from __future__ import annotations

import pytest

from app.core.security import decode_token
from app.core.uow import UnitOfWork
from app.modules.usuarios.model import UsuarioRol
from sqlalchemy import func, select
from tests.modules.admin.conftest import ADMIN_BASE, auth_headers
from tests.modules.admin.helpers import (
    seed_admin_user,
    seed_all_roles,
    set_asignado_por,
    stored_role_assignment,
    stored_roles,
    stored_user,
)

UPDATE_PAYLOAD = {
    "nombre": "Ada",
    "apellido": "Lovelace",
    "email": "ada@example.com",
    "roles": ["CLIENT"],
}


def _update_payload(**overrides) -> dict:
    return {**UPDATE_PAYLOAD, **overrides}


async def _count_role_rows(usuario_id: int) -> int:
    async with UnitOfWork() as uow:
        result = await uow.session.execute(
            select(func.count())
            .select_from(UsuarioRol)
            .where(UsuarioRol.usuario_id == usuario_id)
        )
        return int(result.scalar_one())


@pytest.mark.asyncio
async def test_update_success_returns_updated_user_with_roles_active_and_created_at(client):
    await seed_all_roles()
    admin_id = await seed_admin_user(email="admin@example.com")
    target_id = await seed_admin_user(email="target@example.com", roles=("CLIENT",))

    response = await client.put(
        f"{ADMIN_BASE}/{target_id}",
        headers=auth_headers(admin_id, "admin@example.com"),
        json=_update_payload(roles=["CLIENT", "STOCK"]),
    )

    assert response.status_code == 200
    body = response.json()
    assert body["id"] == target_id
    assert body["nombre"] == "Ada"
    assert body["apellido"] == "Lovelace"
    assert body["email"] == "ada@example.com"
    assert body["roles"] == ["CLIENT", "STOCK"]
    assert body["activo"] is True
    assert "created_at" in body
    assert "password_hash" not in body

    stored = await stored_user(target_id)
    assert stored.nombre == "Ada"
    assert stored.apellido == "Lovelace"
    assert stored.email == "ada@example.com"
    assert await stored_roles(target_id) == ["CLIENT", "STOCK"]


@pytest.mark.asyncio
async def test_update_normalizes_email_to_lowercase(client):
    await seed_all_roles()
    admin_id = await seed_admin_user(email="admin@example.com")
    target_id = await seed_admin_user(email="target@example.com", roles=("CLIENT",))

    response = await client.put(
        f"{ADMIN_BASE}/{target_id}",
        headers=auth_headers(admin_id, "admin@example.com"),
        json=_update_payload(email="New.User@Example.com"),
    )

    assert response.status_code == 200
    assert response.json()["email"] == "new.user@example.com"
    stored = await stored_user(target_id)
    assert stored.email == "new.user@example.com"


@pytest.mark.asyncio
async def test_update_rejects_duplicate_email_with_409_without_partial_changes(client):
    await seed_all_roles()
    admin_id = await seed_admin_user(email="admin@example.com")
    target_id = await seed_admin_user(email="target@example.com", roles=("CLIENT",))
    other_id = await seed_admin_user(email="taken@example.com", roles=("STOCK",))

    response = await client.put(
        f"{ADMIN_BASE}/{target_id}",
        headers=auth_headers(admin_id, "admin@example.com"),
        json=_update_payload(email="TAKEN@example.com", nombre="Changed", roles=["PEDIDOS"]),
    )

    assert response.status_code == 409
    assert response.headers["content-type"].startswith("application/problem+json")
    stored = await stored_user(target_id)
    assert stored.email == "target@example.com"
    assert stored.nombre == "Seed"
    assert await stored_roles(target_id) == ["CLIENT"]
    other = await stored_user(other_id)
    assert other.email == "taken@example.com"


@pytest.mark.asyncio
async def test_update_rejects_email_of_a_soft_deleted_user_with_409(client):
    await seed_all_roles()
    admin_id = await seed_admin_user(email="admin@example.com")
    target_id = await seed_admin_user(email="target@example.com", roles=("CLIENT",))
    await seed_admin_user(email="gone@example.com", deleted=True, roles=("CLIENT",))

    response = await client.put(
        f"{ADMIN_BASE}/{target_id}",
        headers=auth_headers(admin_id, "admin@example.com"),
        json=_update_payload(email="gone@example.com"),
    )

    assert response.status_code == 409
    stored = await stored_user(target_id)
    assert stored.email == "target@example.com"
    assert await stored_roles(target_id) == ["CLIENT"]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "overrides, expected_field",
    [
        ({"roles": []}, "body.roles"),
        ({"roles": ["UNKNOWN"]}, "body.roles"),
        ({"roles": ["CLIENT", "ADMIN", "STOCK", "PEDIDOS", "CLIENT"]}, "body.roles"),
        ({"nombre": "A"}, "body.nombre"),
        ({"apellido": "A"}, "body.apellido"),
        ({"email": "not-an-email"}, "body.email"),
        ({"activo": False}, "body.activo"),
        ({"password_hash": "x"}, "body.password_hash"),
    ],
)
async def test_update_rejects_invalid_payloads_with_400_without_changes(
    client, overrides, expected_field
):
    await seed_all_roles()
    admin_id = await seed_admin_user(email="admin@example.com")
    target_id = await seed_admin_user(email="target@example.com", roles=("CLIENT",))

    response = await client.put(
        f"{ADMIN_BASE}/{target_id}",
        headers=auth_headers(admin_id, "admin@example.com"),
        json=_update_payload(**overrides),
    )

    assert response.status_code == 400
    assert response.headers["content-type"].startswith("application/problem+json")
    body = response.json()
    fields = {error["field"] for error in body["errors"]}
    assert any(
        field == expected_field or field.startswith(f"{expected_field}.")
        for field in fields
    )
    stored = await stored_user(target_id)
    assert stored.email == "target@example.com"
    assert stored.nombre == "Seed"
    assert await stored_roles(target_id) == ["CLIENT"]


@pytest.mark.asyncio
async def test_update_returns_404_for_unknown_or_soft_deleted_user(client):
    await seed_all_roles()
    admin_id = await seed_admin_user(email="admin@example.com")
    deleted_id = await seed_admin_user(email="deleted@example.com", deleted=True, roles=("CLIENT",))

    unknown = await client.put(
        f"{ADMIN_BASE}/999999",
        headers=auth_headers(admin_id, "admin@example.com"),
        json=_update_payload(),
    )
    deleted = await client.put(
        f"{ADMIN_BASE}/{deleted_id}",
        headers=auth_headers(admin_id, "admin@example.com"),
        json=_update_payload(),
    )

    assert unknown.status_code == 404
    assert unknown.headers["content-type"].startswith("application/problem+json")
    assert deleted.status_code == 404
    stored = await stored_user(deleted_id)
    assert stored.nombre == "Seed"
    assert stored.email == "deleted@example.com"


@pytest.mark.asyncio
async def test_update_preserves_unchanged_role_assignments_and_records_actor_for_new_ones(client):
    await seed_all_roles()
    original_actor = await seed_admin_user(email="original@example.com")
    admin_id = await seed_admin_user(email="admin@example.com")
    target_id = await seed_admin_user(email="target@example.com", roles=("CLIENT", "STOCK"))
    await set_asignado_por(target_id, "CLIENT", original_actor)

    response = await client.put(
        f"{ADMIN_BASE}/{target_id}",
        headers=auth_headers(admin_id, "admin@example.com"),
        json=_update_payload(roles=["CLIENT", "PEDIDOS"]),
    )

    assert response.status_code == 200
    assert response.json()["roles"] == ["CLIENT", "PEDIDOS"]
    assert await _count_role_rows(target_id) == 2

    client_assignment = await stored_role_assignment(target_id, "CLIENT")
    assert client_assignment is not None
    assert client_assignment.asignado_por_id == original_actor
    pedidos_assignment = await stored_role_assignment(target_id, "PEDIDOS")
    assert pedidos_assignment is not None
    assert pedidos_assignment.asignado_por_id == admin_id
    assert await stored_role_assignment(target_id, "STOCK") is None


@pytest.mark.asyncio
async def test_update_revokes_refresh_tokens_and_new_login_carries_updated_roles(client):
    await seed_all_roles()
    admin_id = await seed_admin_user(email="admin@example.com")
    target_id = await seed_admin_user(
        email="target@example.com", password="Secret123", roles=("CLIENT",)
    )

    first_login = await client.post(
        "/api/v1/auth/login",
        json={"email": "target@example.com", "password": "Secret123"},
    )
    assert first_login.status_code == 200
    old_refresh = first_login.cookies["refresh_token"]
    old_access = first_login.json()["access_token"]
    assert decode_token(old_access)["roles"] == ["CLIENT"]

    updated = await client.put(
        f"{ADMIN_BASE}/{target_id}",
        headers=auth_headers(admin_id, "admin@example.com"),
        json=_update_payload(roles=["STOCK", "PEDIDOS"]),
    )
    assert updated.status_code == 200

    client.cookies.clear()
    client.cookies.set("refresh_token", old_refresh, path="/api/v1/auth")
    refreshed = await client.post("/api/v1/auth/refresh")
    assert refreshed.status_code == 401

    second_login = await client.post(
        "/api/v1/auth/login",
        json={"email": "ada@example.com", "password": "Secret123"},
    )
    assert second_login.status_code == 200
    new_access = second_login.json()["access_token"]
    assert set(decode_token(new_access)["roles"]) == {"STOCK", "PEDIDOS"}


@pytest.mark.asyncio
async def test_editing_only_name_still_revokes_active_refresh_tokens(client):
    await seed_all_roles()
    admin_id = await seed_admin_user(email="admin@example.com")
    target_id = await seed_admin_user(email="target@example.com", roles=("CLIENT",))

    login = await client.post(
        "/api/v1/auth/login",
        json={"email": "target@example.com", "password": "Secret123"},
    )
    old_refresh = login.cookies["refresh_token"]

    updated = await client.put(
        f"{ADMIN_BASE}/{target_id}",
        headers=auth_headers(admin_id, "admin@example.com"),
        json=_update_payload(nombre="OnlyNameChanged"),
    )
    assert updated.status_code == 200

    client.cookies.clear()
    client.cookies.set("refresh_token", old_refresh, path="/api/v1/auth")
    refreshed = await client.post("/api/v1/auth/refresh")
    assert refreshed.status_code == 401


@pytest.mark.asyncio
async def test_update_requires_auth_and_admin_role(client):
    await seed_all_roles()
    admin_id = await seed_admin_user(email="admin@example.com")
    client_id = await seed_admin_user(email="client@example.com", roles=("CLIENT",))
    target_id = await seed_admin_user(email="target@example.com", roles=("CLIENT",))

    anonymous = await client.put(f"{ADMIN_BASE}/{target_id}", json=_update_payload())
    forbidden = await client.put(
        f"{ADMIN_BASE}/{target_id}",
        headers=auth_headers(client_id, "client@example.com", roles=("CLIENT",)),
        json=_update_payload(nombre="Forbidden"),
    )

    assert anonymous.status_code == 401
    assert forbidden.status_code == 403
    stored = await stored_user(target_id)
    assert stored.nombre == "Seed"
    assert await stored_roles(target_id) == ["CLIENT"]
