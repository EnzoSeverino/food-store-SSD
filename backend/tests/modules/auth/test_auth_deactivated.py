from __future__ import annotations

import pytest

from app.core.uow import UnitOfWork
from app.modules.auth.service import INVALID_CREDENTIALS_DETAIL
from tests.modules.auth.conftest import AUTH_BASE
from tests.modules.auth.helpers import seed_role, seed_user


async def _deactivate(user_id: int) -> None:
    async with UnitOfWork() as uow:
        stored = await uow.usuarios.get_by_id(user_id)
        await uow.usuarios.update(stored, {"activo": False})


async def _refresh_token_count() -> int:
    async with UnitOfWork() as uow:
        return await uow.refresh_tokens.count()


@pytest.mark.asyncio
async def test_login_with_valid_credentials_on_deactivated_account_returns_403_without_tokens(client):
    await seed_role()
    user_id = await seed_user(email="ada@example.com", password="Secret123")
    await _deactivate(user_id)

    response = await client.post(
        f"{AUTH_BASE}/login",
        json={"email": "ada@example.com", "password": "Secret123"},
    )

    assert response.status_code == 403
    assert response.headers["content-type"].startswith("application/problem+json")
    body = response.json()
    assert body["status"] == 403
    assert body["detail"] == "Cuenta desactivada"
    assert body["type"].startswith("urn:foodstore:error:")
    assert "access_token" not in body
    assert "refresh_token" not in body
    assert await _refresh_token_count() == 0


@pytest.mark.asyncio
async def test_wrong_password_on_deactivated_account_keeps_the_shared_401_detail(client):
    await seed_role()
    user_id = await seed_user(email="ada@example.com", password="Secret123")
    await _deactivate(user_id)

    deactivated_wrong = await client.post(
        f"{AUTH_BASE}/login",
        json={"email": "ada@example.com", "password": "Wrong123"},
    )
    unknown_email = await client.post(
        f"{AUTH_BASE}/login",
        json={"email": "nobody@example.com", "password": "Wrong123"},
    )

    assert deactivated_wrong.status_code == 401
    assert unknown_email.status_code == 401
    assert deactivated_wrong.headers["www-authenticate"] == "Bearer"
    assert deactivated_wrong.json()["detail"] == INVALID_CREDENTIALS_DETAIL
    assert deactivated_wrong.json()["detail"] == unknown_email.json()["detail"]


@pytest.mark.asyncio
async def test_login_on_active_account_is_unchanged(client):
    await seed_role()
    await seed_user(email="ada@example.com", password="Secret123")

    response = await client.post(
        f"{AUTH_BASE}/login",
        json={"email": "ada@example.com", "password": "Secret123"},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["access_token"]
    assert body["refresh_token"]
    assert body["token_type"] == "bearer"
