from __future__ import annotations

import pytest

from sqlalchemy import func, select

from app.core.security import verify_password
from app.core.uow import UnitOfWork
from app.modules.refreshtokens.model import RefreshToken
from tests.modules.auth.helpers import seed_user
from tests.modules.users.conftest import USERS_BASE, auth_headers


PROFILE_PAYLOAD = {
    "nombre": "Ada",
    "apellido": "Lovelace",
    "email": "ada@example.com",
}


async def stored_user(user_id: int):
    async with UnitOfWork() as uow:
        return await uow.usuarios.get_by_id(user_id)


def assert_no_password_hash(body: dict) -> None:
    assert "password_hash" not in body
    assert "password" not in body


@pytest.mark.asyncio
async def test_openapi_lists_the_three_profile_routes(client):
    response = await client.get("/openapi.json")

    assert response.status_code == 200
    paths = response.json()["paths"]
    assert "get" in paths[f"{USERS_BASE}/me"]
    assert "patch" in paths[f"{USERS_BASE}/me"]
    assert "post" in paths[f"{USERS_BASE}/me/password"]


@pytest.mark.asyncio
async def test_get_me_returns_own_profile_without_credentials(client):
    user_id = await seed_user(email=PROFILE_PAYLOAD["email"])

    response = await client.get(
        f"{USERS_BASE}/me",
        headers=auth_headers(user_id, PROFILE_PAYLOAD["email"]),
    )

    assert response.status_code == 200
    body = response.json()
    assert body["id"] == user_id
    assert body["nombre"] == "Seed"
    assert body["apellido"] == "User"
    assert body["email"] == PROFILE_PAYLOAD["email"]
    assert body["roles"] == ["CLIENT"]
    assert "created_at" in body
    assert_no_password_hash(body)


@pytest.mark.asyncio
async def test_get_me_without_token_returns_401(client):
    response = await client.get(f"{USERS_BASE}/me")

    assert response.status_code == 401
    assert response.headers["content-type"].startswith("application/problem+json")


@pytest.mark.asyncio
async def test_patch_me_updates_profile_and_normalizes_email(client):
    user_id = await seed_user(email="old@example.com")

    response = await client.patch(
        f"{USERS_BASE}/me",
        headers=auth_headers(user_id, "old@example.com"),
        json={**PROFILE_PAYLOAD, "email": "NEW.User@Example.com"},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["nombre"] == "Ada"
    assert body["apellido"] == "Lovelace"
    assert body["email"] == "new.user@example.com"
    assert body["roles"] == ["CLIENT"]
    assert_no_password_hash(body)

    stored = await stored_user(user_id)
    assert stored.email == "new.user@example.com"


@pytest.mark.asyncio
async def test_patch_me_rejects_duplicate_email_with_409(client):
    user_id = await seed_user(email="owner@example.com")
    await seed_user(email="taken@example.com")

    response = await client.patch(
        f"{USERS_BASE}/me",
        headers=auth_headers(user_id, "owner@example.com"),
        json={**PROFILE_PAYLOAD, "email": "TAKEN@example.com"},
    )

    assert response.status_code == 409
    assert response.headers["content-type"].startswith("application/problem+json")
    stored = await stored_user(user_id)
    assert stored.email == "owner@example.com"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "payload, field",
    [
        ({"nombre": "A", "apellido": "Lovelace", "email": "ada@example.com"}, "body.nombre"),
        ({"nombre": "Ada", "email": "ada@example.com"}, "body.apellido"),
        ({"nombre": "Ada", "apellido": "Lovelace", "email": "not-an-email"}, "body.email"),
        ({**PROFILE_PAYLOAD, "role": "ADMIN"}, "body.role"),
    ],
)
async def test_patch_me_rejects_invalid_payload_with_400(client, payload, field):
    user_id = await seed_user(email="owner@example.com")

    response = await client.patch(
        f"{USERS_BASE}/me",
        headers=auth_headers(user_id, "owner@example.com"),
        json=payload,
    )

    assert response.status_code == 400
    body = response.json()
    assert body["status"] == 400
    assert field in {error["field"] for error in body["errors"]}
    stored = await stored_user(user_id)
    assert stored.email == "owner@example.com"
    assert stored.nombre == "Seed"


@pytest.mark.asyncio
async def test_change_password_returns_204_and_stores_only_a_hash(client):
    user_id = await seed_user(email="owner@example.com", password="OldSecret123")

    response = await client.post(
        f"{USERS_BASE}/me/password",
        headers=auth_headers(user_id, "owner@example.com"),
        json={"current_password": "OldSecret123", "new_password": "NewSecret123"},
    )

    assert response.status_code == 204
    assert response.content == b""

    stored = await stored_user(user_id)
    assert stored.password_hash != "NewSecret123"
    assert verify_password("NewSecret123", stored.password_hash)
    assert not verify_password("OldSecret123", stored.password_hash)


@pytest.mark.asyncio
async def test_change_password_rejects_wrong_current_password_with_400(client):
    user_id = await seed_user(email="owner@example.com", password="OldSecret123")

    response = await client.post(
        f"{USERS_BASE}/me/password",
        headers=auth_headers(user_id, "owner@example.com"),
        json={"current_password": "WrongSecret", "new_password": "NewSecret123"},
    )

    assert response.status_code == 400
    body = response.json()
    assert "body.current_password" in {error["field"] for error in body["errors"]}
    stored = await stored_user(user_id)
    assert verify_password("OldSecret123", stored.password_hash)


@pytest.mark.asyncio
async def test_change_password_rejects_invalid_new_password_with_400(client):
    user_id = await seed_user(email="owner@example.com", password="OldSecret123")

    response = await client.post(
        f"{USERS_BASE}/me/password",
        headers=auth_headers(user_id, "owner@example.com"),
        json={"current_password": "OldSecret123", "new_password": "short"},
    )

    assert response.status_code == 400
    body = response.json()
    assert "body.new_password" in {error["field"] for error in body["errors"]}
    stored = await stored_user(user_id)
    assert verify_password("OldSecret123", stored.password_hash)


async def _login_tokens(client, email: str, password: str) -> dict:
    response = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
    )
    assert response.status_code == 200
    return response.json()


async def _active_refresh_count(user_id: int) -> int:
    async with UnitOfWork() as uow:
        return (
            await uow.session.execute(
                select(func.count())
                .select_from(RefreshToken)
                .where(
                    RefreshToken.usuario_id == user_id,
                    RefreshToken.revoked_at.is_(None),
                )
            )
        ).scalar_one()


@pytest.mark.asyncio
async def test_change_password_revokes_all_active_refresh_tokens(client):
    user_id = await seed_user(email="owner@example.com", password="OldSecret123")
    first = await _login_tokens(client, "owner@example.com", "OldSecret123")
    second = await _login_tokens(client, "owner@example.com", "OldSecret123")
    assert await _active_refresh_count(user_id) == 2

    response = await client.post(
        f"{USERS_BASE}/me/password",
        headers={"Authorization": f"Bearer {first['access_token']}"},
        json={"current_password": "OldSecret123", "new_password": "NewSecret123"},
    )

    assert response.status_code == 204
    assert await _active_refresh_count(user_id) == 0

    for session in (first, second):
        refreshed = await client.post(
            "/api/v1/auth/refresh",
            json={"refresh_token": session["refresh_token"]},
        )
        assert refreshed.status_code == 401


@pytest.mark.asyncio
async def test_change_password_is_rate_limited_after_five_attempts(client):
    user_id = await seed_user(email="owner@example.com", password="OldSecret123")
    headers = auth_headers(user_id, "owner@example.com")

    for attempt in range(5):
        response = await client.post(
            f"{USERS_BASE}/me/password",
            headers=headers,
            json={"current_password": "WrongPassword", "new_password": "NewSecret123"},
        )
        assert response.status_code == 400, f"attempt {attempt + 1} should reach validation"

    blocked = await client.post(
        f"{USERS_BASE}/me/password",
        headers=headers,
        json={"current_password": "WrongPassword", "new_password": "NewSecret123"},
    )
    assert blocked.status_code == 429
    assert blocked.headers["Retry-After"] == "900"
    assert blocked.headers["content-type"].startswith("application/problem+json")
    body = blocked.json()
    assert body["status"] == 429
    assert body["type"] == "urn:foodstore:error:rate-limit"


@pytest.mark.asyncio
async def test_patch_me_revokes_refresh_tokens_when_email_changes(client):
    user_id = await seed_user(email="old@example.com", password="Secret123")
    tokens = await _login_tokens(client, "old@example.com", "Secret123")
    assert await _active_refresh_count(user_id) == 1

    response = await client.patch(
        f"{USERS_BASE}/me",
        headers={"Authorization": f"Bearer {tokens['access_token']}"},
        json={**PROFILE_PAYLOAD, "email": "new@example.com"},
    )

    assert response.status_code == 200
    assert await _active_refresh_count(user_id) == 0

    refreshed = await client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": tokens["refresh_token"]},
    )
    assert refreshed.status_code == 401


@pytest.mark.asyncio
async def test_patch_me_keeps_refresh_tokens_when_email_is_unchanged(client):
    user_id = await seed_user(email="same@example.com", password="Secret123")
    tokens = await _login_tokens(client, "same@example.com", "Secret123")
    assert await _active_refresh_count(user_id) == 1

    response = await client.patch(
        f"{USERS_BASE}/me",
        headers={"Authorization": f"Bearer {tokens['access_token']}"},
        json={"nombre": "Ada", "apellido": "Byron", "email": "SAME@example.com"},
    )

    assert response.status_code == 200
    assert await _active_refresh_count(user_id) == 1

    refreshed = await client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": tokens["refresh_token"]},
    )
    assert refreshed.status_code == 200


@pytest.mark.asyncio
async def test_patch_me_sanitizes_html_and_control_chars(client):
    user_id = await seed_user(email="san@example.com")

    response = await client.patch(
        f"{USERS_BASE}/me",
        headers=auth_headers(user_id, "san@example.com"),
        json={"nombre": "<i>Ada</i>\x00", "apellido": "Lovelace & Co\u202e", "email": "san@example.com"},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["nombre"] == "Ada"
    assert body["apellido"] == "Lovelace & Co"
