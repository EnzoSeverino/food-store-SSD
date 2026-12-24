import pytest

from sqlalchemy import func, select

from app.core.config import get_settings
from app.core.uow import UnitOfWork
from app.main import create_app
from app.modules.refreshtokens.model import RefreshToken
from tests.modules.auth.conftest import AUTH_BASE, make_client
from tests.modules.auth.helpers import seed_role, seed_user


def _problem(response) -> dict:
    assert response.headers["content-type"].startswith("application/problem+json")
    return response.json()


def _bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _set_refresh_cookie(client, token: str) -> None:
    client.cookies.clear()
    client.cookies.set("refresh_token", token, path="/api/v1/auth")


@pytest.mark.asyncio
async def test_login_returns_a_bearer_session_with_the_configured_lifetime(client):
    await seed_role()
    await seed_user(email="ada@example.com", password="Secret123")

    response = await client.post(
        f"{AUTH_BASE}/login",
        json={"email": "ada@example.com", "password": "Secret123"},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["token_type"] == "bearer"
    assert body["expires_in"] == 1800
    assert body["access_token"]
    assert "refresh_token" not in body
    set_cookie = response.headers.get("set-cookie", "").lower()
    assert "refresh_token=" in set_cookie
    assert "httponly" in set_cookie
    assert "path=/api/v1/auth" in set_cookie
    assert "samesite=lax" in set_cookie
    assert response.cookies["refresh_token"]


@pytest.mark.asyncio
async def test_register_sets_httponly_cookie_and_omits_refresh_from_json(client):
    await seed_role()

    response = await client.post(
        f"{AUTH_BASE}/register",
        json={
            "nombre": "Ada",
            "apellido": "Lovelace",
            "email": "new@example.com",
            "password": "Secret123",
        },
    )

    assert response.status_code == 201
    body = response.json()
    assert body["access_token"]
    assert "refresh_token" not in body
    set_cookie = response.headers.get("set-cookie", "").lower()
    assert "refresh_token=" in set_cookie
    assert "httponly" in set_cookie
    assert "path=/api/v1/auth" in set_cookie


@pytest.mark.asyncio
async def test_cookie_secure_flag_enabled_in_production(monkeypatch, settings):
    monkeypatch.setenv("DATABASE_URL", settings.TEST_DATABASE_URL)
    monkeypatch.setenv("SECRET_KEY", settings.SECRET_KEY)
    monkeypatch.setenv("CORS_ORIGINS", "https://app.example.com")
    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.delenv("COOKIE_SECURE", raising=False)
    get_settings.cache_clear()
    app = create_app()
    await seed_role()
    await seed_user(email="prod@example.com", password="Secret123")

    try:
        async with make_client(app) as prod_client:
            res = await prod_client.post(
                f"{AUTH_BASE}/login",
                json={"email": "prod@example.com", "password": "Secret123"},
            )
            assert res.status_code == 200
            set_cookie = res.headers.get("set-cookie", "").lower()
            assert "secure" in set_cookie
            assert "httponly" in set_cookie
            assert "samesite=lax" in set_cookie
    finally:
        monkeypatch.setenv("ENVIRONMENT", "development")
        monkeypatch.setenv("CORS_ORIGINS", "http://localhost:5173")
        get_settings.cache_clear()


@pytest.mark.asyncio
async def test_unknown_email_and_wrong_password_return_the_same_401(client):
    await seed_role()
    await seed_user(email="ada@example.com", password="Secret123")

    wrong_password = await client.post(
        f"{AUTH_BASE}/login",
        json={"email": "ada@example.com", "password": "Wrong123"},
    )
    unknown_email = await client.post(
        f"{AUTH_BASE}/login",
        json={"email": "nobody@example.com", "password": "Secret123"},
    )

    assert wrong_password.status_code == 401
    assert unknown_email.status_code == 401
    assert wrong_password.headers["www-authenticate"] == "Bearer"
    assert unknown_email.headers["www-authenticate"] == "Bearer"
    # Nothing distinguishes "no such user" from "bad password".
    assert _problem(wrong_password) == _problem(unknown_email)


@pytest.mark.asyncio
async def test_refresh_rotates_the_token_and_invalidates_the_previous_one(client):
    await seed_role()
    await seed_user(email="ada@example.com")

    login = await client.post(
        f"{AUTH_BASE}/login",
        json={"email": "ada@example.com", "password": "Secret123"},
    )
    first_refresh = login.cookies["refresh_token"]

    _set_refresh_cookie(client, first_refresh)
    rotated = await client.post(f"{AUTH_BASE}/refresh")

    assert rotated.status_code == 200
    assert "refresh_token" not in rotated.json()
    second_refresh = rotated.cookies["refresh_token"]
    assert second_refresh != first_refresh

    _set_refresh_cookie(client, first_refresh)
    reused = await client.post(f"{AUTH_BASE}/refresh")

    assert reused.status_code == 401
    assert reused.headers["www-authenticate"] == "Bearer"
    assert _problem(reused)["status"] == 401


@pytest.mark.asyncio
async def test_refresh_without_cookie_returns_401(client):
    response = await client.post(f"{AUTH_BASE}/refresh")

    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"


@pytest.mark.asyncio
async def test_refresh_and_logout_validate_origin_and_referer(client):
    await seed_role()
    await seed_user(email="ada@example.com")

    login = await client.post(
        f"{AUTH_BASE}/login",
        json={"email": "ada@example.com", "password": "Secret123"},
    )
    access_token = login.json()["access_token"]
    refresh_token = login.cookies["refresh_token"]

    _set_refresh_cookie(client, refresh_token)
    bad_origin = await client.post(
        f"{AUTH_BASE}/refresh",
        headers={"Origin": "https://evil.example"},
    )
    assert bad_origin.status_code == 403

    bad_referer = await client.post(
        f"{AUTH_BASE}/refresh",
        headers={"Referer": "https://evil.example/attack"},
    )
    assert bad_referer.status_code == 403

    bad_logout_origin = await client.post(
        f"{AUTH_BASE}/logout",
        headers={**_bearer(access_token), "Origin": "https://evil.example"},
    )
    assert bad_logout_origin.status_code == 403

    ok_origin = await client.post(
        f"{AUTH_BASE}/refresh",
        headers={"Origin": "http://localhost:5173"},
    )
    assert ok_origin.status_code == 200
    assert ok_origin.cookies["refresh_token"]


@pytest.mark.asyncio
async def test_replay_revokes_every_active_token(client):
    await seed_role()
    await seed_user(email="ada@example.com")

    login = await client.post(
        f"{AUTH_BASE}/login",
        json={"email": "ada@example.com", "password": "Secret123"},
    )
    first_refresh = login.cookies["refresh_token"]

    _set_refresh_cookie(client, first_refresh)
    rotated = await client.post(f"{AUTH_BASE}/refresh")
    second_refresh = rotated.cookies["refresh_token"]

    # Presenting the already-rotated token is a replay.
    _set_refresh_cookie(client, first_refresh)
    replay = await client.post(f"{AUTH_BASE}/refresh")
    assert replay.status_code == 401

    # The replay revoked the newest token as well, so even it no longer works.
    _set_refresh_cookie(client, second_refresh)
    after_replay = await client.post(f"{AUTH_BASE}/refresh")
    assert after_replay.status_code == 401


@pytest.mark.asyncio
async def test_logout_revokes_the_refresh_token_clears_cookie_and_returns_204(client):
    await seed_role()
    await seed_user(email="ada@example.com")

    login = await client.post(
        f"{AUTH_BASE}/login",
        json={"email": "ada@example.com", "password": "Secret123"},
    )
    access_token = login.json()["access_token"]
    refresh_token = login.cookies["refresh_token"]

    _set_refresh_cookie(client, refresh_token)
    logout = await client.post(
        f"{AUTH_BASE}/logout",
        headers=_bearer(access_token),
    )

    assert logout.status_code == 204
    assert logout.content == b""
    set_cookie = logout.headers.get("set-cookie", "").lower()
    assert "refresh_token=" in set_cookie
    assert "max-age=0" in set_cookie
    assert "path=/api/v1/auth" in set_cookie

    _set_refresh_cookie(client, refresh_token)
    refresh = await client.post(f"{AUTH_BASE}/refresh")
    assert refresh.status_code == 401


@pytest.mark.asyncio
async def test_logout_requires_a_bearer_token(client):
    response = await client.post(f"{AUTH_BASE}/logout")

    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"


@pytest.mark.asyncio
async def test_auth_me_returns_the_profile_without_secrets(client):
    await seed_role()
    await seed_user(email="ada@example.com", roles=("CLIENT", "PEDIDOS"))

    login = await client.post(
        f"{AUTH_BASE}/login",
        json={"email": "ada@example.com", "password": "Secret123"},
    )
    access_token = login.json()["access_token"]

    response = await client.get(f"{AUTH_BASE}/me", headers=_bearer(access_token))

    assert response.status_code == 200
    body = response.json()
    assert body["email"] == "ada@example.com"
    assert body["nombre"] == "Seed"
    assert body["apellido"] == "User"
    assert set(body["roles"]) == {"CLIENT", "PEDIDOS"}
    assert "created_at" in body
    assert "password_hash" not in body


@pytest.mark.asyncio
async def test_refresh_keeps_exactly_one_active_refresh_token_across_rotations(client):
    await seed_role()
    user_id = await seed_user(email="ada@example.com")

    login = await client.post(
        f"{AUTH_BASE}/login",
        json={"email": "ada@example.com", "password": "Secret123"},
    )
    current_refresh = login.cookies["refresh_token"]

    for _ in range(3):
        _set_refresh_cookie(client, current_refresh)
        rotated = await client.post(f"{AUTH_BASE}/refresh")
        assert rotated.status_code == 200
        current_refresh = rotated.cookies["refresh_token"]

        async with UnitOfWork() as uow:
            active_count = (
                await uow.session.execute(
                    select(func.count())
                    .select_from(RefreshToken)
                    .where(
                        RefreshToken.usuario_id == user_id,
                        RefreshToken.revoked_at.is_(None),
                    )
                )
            ).scalar_one()
        assert active_count == 1

    # Logout with the returned cookie leaves zero active tokens (no orphan leaked).
    _set_refresh_cookie(client, current_refresh)
    logout = await client.post(
        f"{AUTH_BASE}/logout",
        headers=_bearer(rotated.json()["access_token"]),
    )
    assert logout.status_code == 204
    async with UnitOfWork() as uow:
        remaining = (
            await uow.session.execute(
                select(func.count())
                .select_from(RefreshToken)
                .where(
                    RefreshToken.usuario_id == user_id,
                    RefreshToken.revoked_at.is_(None),
                )
            )
        ).scalar_one()
    assert remaining == 0


@pytest.mark.asyncio
async def test_soft_deleted_user_login_returns_indistinguishable_401(client):
    await seed_role()
    user_id = await seed_user(email="deleted@example.com", password="Secret123")
    await seed_user(email="active@example.com", password="Secret123")

    async with UnitOfWork() as uow:
        stored = await uow.usuarios.get_by_id(user_id)
        assert stored is not None and stored.activo is True
        await uow.usuarios.soft_delete(stored)

    deleted_attempt = await client.post(
        f"{AUTH_BASE}/login",
        json={"email": "deleted@example.com", "password": "Secret123"},
    )
    wrong_password = await client.post(
        f"{AUTH_BASE}/login",
        json={"email": "active@example.com", "password": "Wrong123"},
    )
    unknown_email = await client.post(
        f"{AUTH_BASE}/login",
        json={"email": "nobody@example.com", "password": "Secret123"},
    )

    assert deleted_attempt.status_code == 401
    assert deleted_attempt.headers["www-authenticate"] == "Bearer"
    assert _problem(deleted_attempt) == _problem(wrong_password)
    assert _problem(deleted_attempt) == _problem(unknown_email)

    async with UnitOfWork() as uow:
        token_count = (
            await uow.session.execute(
                select(func.count())
                .select_from(RefreshToken)
                .where(RefreshToken.usuario_id == user_id)
            )
        ).scalar_one()
    assert token_count == 0


@pytest.mark.asyncio
async def test_auth_me_rejects_a_missing_token(client):
    response = await client.get(f"{AUTH_BASE}/me")

    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"
