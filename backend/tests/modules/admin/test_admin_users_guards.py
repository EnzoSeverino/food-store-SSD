from __future__ import annotations

import asyncio

import pytest

from app.core.uow import UnitOfWork
from tests.modules.admin.conftest import ADMIN_BASE, auth_headers
from tests.modules.admin.helpers import (
    seed_admin_user,
    seed_all_roles,
    stored_roles,
    stored_user,
)

EDIT_PAYLOAD = {
    "nombre": "Seed",
    "apellido": "User",
    "email": "admin@example.com",
    "roles": ["CLIENT"],
}


async def _login(client, email: str, password: str = "Secret123") -> str:
    response = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
    )
    assert response.status_code == 200
    return response.cookies["refresh_token"]


async def _active_admin_ids() -> list[int]:
    async with UnitOfWork() as uow:
        return await uow.admin_usuarios.get_active_admin_ids_for_update()


@pytest.mark.asyncio
async def test_last_active_admin_cannot_lose_admin_role(client):
    await seed_all_roles()
    admin_id = await seed_admin_user(email="admin@example.com", roles=("ADMIN",))
    refresh_token = await _login(client, "admin@example.com")

    response = await client.put(
        f"{ADMIN_BASE}/{admin_id}",
        headers=auth_headers(admin_id, "admin@example.com"),
        json={**EDIT_PAYLOAD, "roles": ["CLIENT"]},
    )

    assert response.status_code == 409
    assert response.headers["content-type"].startswith("application/problem+json")
    assert await stored_roles(admin_id) == ["ADMIN"]
    stored = await stored_user(admin_id)
    assert stored.activo is True

    client.cookies.clear()
    client.cookies.set("refresh_token", refresh_token, path="/api/v1/auth")
    refreshed = await client.post("/api/v1/auth/refresh")
    assert refreshed.status_code == 200


@pytest.mark.asyncio
async def test_last_active_admin_cannot_be_deactivated(client):
    await seed_all_roles()
    admin_id = await seed_admin_user(email="admin@example.com", roles=("ADMIN",))
    refresh_token = await _login(client, "admin@example.com")

    response = await client.patch(
        f"{ADMIN_BASE}/{admin_id}/estado",
        headers=auth_headers(admin_id, "admin@example.com"),
        json={"activo": False},
    )

    assert response.status_code == 409
    assert await stored_roles(admin_id) == ["ADMIN"]
    stored = await stored_user(admin_id)
    assert stored.activo is True

    client.cookies.clear()
    client.cookies.set("refresh_token", refresh_token, path="/api/v1/auth")
    refreshed = await client.post("/api/v1/auth/refresh")
    assert refreshed.status_code == 200


@pytest.mark.asyncio
async def test_removing_admin_and_deactivating_are_allowed_with_another_active_admin(client):
    await seed_all_roles()
    first = await seed_admin_user(email="first@example.com", roles=("ADMIN",))
    second = await seed_admin_user(email="second@example.com", roles=("ADMIN",))
    third = await seed_admin_user(email="third@example.com", roles=("ADMIN",))

    demoted = await client.put(
        f"{ADMIN_BASE}/{second}",
        headers=auth_headers(first, "first@example.com"),
        json={
            "nombre": "Seed",
            "apellido": "User",
            "email": "second@example.com",
            "roles": ["CLIENT"],
        },
    )
    deactivated = await client.patch(
        f"{ADMIN_BASE}/{third}/estado",
        headers=auth_headers(first, "first@example.com"),
        json={"activo": False},
    )

    assert demoted.status_code == 200
    assert demoted.json()["roles"] == ["CLIENT"]
    assert deactivated.status_code == 200
    assert deactivated.json()["activo"] is False
    assert await _active_admin_ids() == [first]


@pytest.mark.asyncio
async def test_inactive_admin_does_not_count_as_active_admin(client):
    await seed_all_roles()
    only_active = await seed_admin_user(email="active@example.com", roles=("ADMIN",))
    await seed_admin_user(
        email="inactive@example.com",
        roles=("ADMIN",),
        activo=False,
    )

    demote = await client.put(
        f"{ADMIN_BASE}/{only_active}",
        headers=auth_headers(only_active, "active@example.com"),
        json={**EDIT_PAYLOAD, "email": "active@example.com", "roles": ["CLIENT"]},
    )
    deactivate = await client.patch(
        f"{ADMIN_BASE}/{only_active}/estado",
        headers=auth_headers(only_active, "active@example.com"),
        json={"activo": False},
    )

    assert demote.status_code == 409
    assert deactivate.status_code == 409
    assert await stored_roles(only_active) == ["ADMIN"]
    stored = await stored_user(only_active)
    assert stored.activo is True


@pytest.mark.asyncio
async def test_soft_deleted_admin_does_not_count_as_active_admin(client):
    await seed_all_roles()
    only_active = await seed_admin_user(email="active@example.com", roles=("ADMIN",))
    await seed_admin_user(email="deleted@example.com", roles=("ADMIN",), deleted=True)

    response = await client.patch(
        f"{ADMIN_BASE}/{only_active}/estado",
        headers=auth_headers(only_active, "active@example.com"),
        json={"activo": False},
    )

    assert response.status_code == 409
    stored = await stored_user(only_active)
    assert stored.activo is True


@pytest.mark.asyncio
async def test_concurrent_role_demotions_leave_one_active_admin(client):
    await seed_all_roles()
    first = await seed_admin_user(email="first@example.com", roles=("ADMIN",))
    second = await seed_admin_user(email="second@example.com", roles=("ADMIN",))

    first_response, second_response = await asyncio.gather(
        client.put(
            f"{ADMIN_BASE}/{first}",
            headers=auth_headers(first, "first@example.com"),
            json={
                "nombre": "Seed",
                "apellido": "User",
                "email": "first@example.com",
                "roles": ["CLIENT"],
            },
        ),
        client.put(
            f"{ADMIN_BASE}/{second}",
            headers=auth_headers(second, "second@example.com"),
            json={
                "nombre": "Seed",
                "apellido": "User",
                "email": "second@example.com",
                "roles": ["CLIENT"],
            },
        ),
    )

    statuses = sorted([first_response.status_code, second_response.status_code])
    assert statuses == [200, 409]
    remaining = await _active_admin_ids()
    assert len(remaining) == 1
    assert remaining[0] in {first, second}
    roles_by_id = {first: await stored_roles(first), second: await stored_roles(second)}
    assert roles_by_id[remaining[0]] == ["ADMIN"]
    demoted_id = first if remaining[0] == second else second
    assert roles_by_id[demoted_id] == ["CLIENT"]


@pytest.mark.asyncio
async def test_concurrent_role_demotions_with_barrier_leave_one_active_admin(client, monkeypatch):
    from app.modules.admin.repository import AdminUsuarioRepository

    await seed_all_roles()
    first = await seed_admin_user(email="first@example.com", roles=("ADMIN",))
    second = await seed_admin_user(email="second@example.com", roles=("ADMIN",))

    barrier = asyncio.Barrier(2)
    original_guard = AdminUsuarioRepository.get_active_admin_ids_for_update

    async def synchronized_guard(self) -> list[int]:
        await asyncio.wait_for(barrier.wait(), timeout=5.0)
        return await original_guard(self)

    with monkeypatch.context() as mp:
        mp.setattr(AdminUsuarioRepository, "get_active_admin_ids_for_update", synchronized_guard)
        first_response, second_response = await asyncio.gather(
            client.put(
                f"{ADMIN_BASE}/{first}",
                headers=auth_headers(first, "first@example.com"),
                json={
                    "nombre": "Seed",
                    "apellido": "User",
                    "email": "first@example.com",
                    "roles": ["CLIENT"],
                },
            ),
            client.put(
                f"{ADMIN_BASE}/{second}",
                headers=auth_headers(second, "second@example.com"),
                json={
                    "nombre": "Seed",
                    "apellido": "User",
                    "email": "second@example.com",
                    "roles": ["CLIENT"],
                },
            ),
        )

    statuses = sorted([first_response.status_code, second_response.status_code])
    assert statuses == [200, 409]
    remaining = await _active_admin_ids()
    assert len(remaining) == 1
    assert remaining[0] in {first, second}
    roles_by_id = {first: await stored_roles(first), second: await stored_roles(second)}
    assert roles_by_id[remaining[0]] == ["ADMIN"]
    demoted_id = first if remaining[0] == second else second
    assert roles_by_id[demoted_id] == ["CLIENT"]


@pytest.mark.asyncio
async def test_concurrent_deactivations_leave_one_active_admin(client):
    await seed_all_roles()
    first = await seed_admin_user(email="first@example.com", roles=("ADMIN",))
    second = await seed_admin_user(email="second@example.com", roles=("ADMIN",))

    first_response, second_response = await asyncio.gather(
        client.patch(
            f"{ADMIN_BASE}/{first}/estado",
            headers=auth_headers(first, "first@example.com"),
            json={"activo": False},
        ),
        client.patch(
            f"{ADMIN_BASE}/{second}/estado",
            headers=auth_headers(second, "second@example.com"),
            json={"activo": False},
        ),
    )

    statuses = sorted([first_response.status_code, second_response.status_code])
    assert statuses == [200, 409]
    remaining = await _active_admin_ids()
    assert len(remaining) == 1
    assert remaining[0] in {first, second}
    assert (await stored_user(remaining[0])).activo is True
