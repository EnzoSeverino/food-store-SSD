from __future__ import annotations

import pytest
from google.auth.exceptions import GoogleAuthError

from app.core.config import get_settings
from app.core.uow import UnitOfWork
from tests.modules.auth.helpers import seed_role, seed_user

AUTH_GOOGLE_URL = "/api/v1/auth/google"
AUTH_LOGIN_URL = "/api/v1/auth/login"
AUTH_ME_URL = "/api/v1/auth/me"
AUTH_REFRESH_URL = "/api/v1/auth/refresh"
USERS_ME_URL = "/api/v1/users/me"
USERS_PASSWORD_URL = "/api/v1/users/me/password"


def _set_google_client_id(monkeypatch, value: str) -> None:
    monkeypatch.setattr(get_settings(), "GOOGLE_CLIENT_ID", value)


@pytest.mark.asyncio
async def test_google_login_returns_503_when_not_configured(client, monkeypatch):
    _set_google_client_id(monkeypatch, "")

    response = await client.post(AUTH_GOOGLE_URL, json={"credential": "fake-id-token"})

    assert response.status_code == 503
    assert response.headers["content-type"].startswith("application/problem+json")
    assert response.json()["type"] == "urn:foodstore:error:google-auth-not-configured"


@pytest.mark.asyncio
async def test_google_login_rejects_unknown_field(client, monkeypatch):
    _set_google_client_id(monkeypatch, "test-client-id.apps.googleusercontent.com")

    response = await client.post(
        AUTH_GOOGLE_URL,
        json={"credential": "fake-id-token", "rol": "ADMIN"},
    )

    assert response.status_code == 400
    assert response.headers["content-type"].startswith("application/problem+json")


@pytest.mark.asyncio
async def test_google_login_rejects_invalid_token_and_unverified_email(client, monkeypatch):
    _set_google_client_id(monkeypatch, "test-client-id.apps.googleusercontent.com")

    async def raise_invalid(credential: str, client_id: str) -> dict:
        raise ValueError("Token expired")

    monkeypatch.setattr("app.modules.auth.service._verify_google_id_token", raise_invalid)
    bad = await client.post(AUTH_GOOGLE_URL, json={"credential": "expired"})
    assert bad.status_code == 401
    assert bad.json()["type"] == "urn:foodstore:error:invalid-google-token"

    async def raise_auth_error(credential: str, client_id: str) -> dict:
        raise GoogleAuthError("Malformed cert")

    monkeypatch.setattr("app.modules.auth.service._verify_google_id_token", raise_auth_error)
    bad2 = await client.post(AUTH_GOOGLE_URL, json={"credential": "malformed"})
    assert bad2.status_code == 401
    assert bad2.json()["type"] == "urn:foodstore:error:invalid-google-token"

    async def unverified(credential: str, client_id: str) -> dict:
        return {
            "sub": "google-sub-unverified",
            "email": "no@example.com",
            "email_verified": False,
        }

    monkeypatch.setattr("app.modules.auth.service._verify_google_id_token", unverified)
    bad3 = await client.post(AUTH_GOOGLE_URL, json={"credential": "unverified"})
    assert bad3.status_code == 401
    assert bad3.json()["type"] == "urn:foodstore:error:invalid-google-token"


@pytest.mark.asyncio
async def test_google_login_creates_user_reuses_sub_and_handles_oauth_only_guards(
    client,
    monkeypatch,
):
    await seed_role("CLIENT")
    _set_google_client_id(monkeypatch, "test-client-id.apps.googleusercontent.com")

    async def valid_claims(credential: str, client_id: str) -> dict:
        assert client_id == "test-client-id.apps.googleusercontent.com"
        return {
            "sub": "google-sub-123",
            "email": "Grace@Example.com",
            "email_verified": True,
            "given_name": "Grace",
            "family_name": "Hopper",
        }

    monkeypatch.setattr("app.modules.auth.service._verify_google_id_token", valid_claims)

    first = await client.post(AUTH_GOOGLE_URL, json={"credential": "valid-token"})
    assert first.status_code == 200
    body = first.json()
    assert "access_token" in body
    assert body["token_type"] == "bearer"
    assert "refresh_token" not in body
    set_cookie = first.headers.get("set-cookie", "")
    assert "refresh_token=" in set_cookie
    assert "httponly" in set_cookie.lower()

    access_token = body["access_token"]
    me_resp = await client.get(AUTH_ME_URL, headers={"Authorization": f"Bearer {access_token}"})
    assert me_resp.status_code == 200
    me_data = me_resp.json()
    assert me_data["email"] == "grace@example.com"
    assert me_data["nombre"] == "Grace"
    assert me_data["apellido"] == "Hopper"
    assert me_data["roles"] == ["CLIENT"]

    # Refresh cookie works identically to /auth/login.
    refreshed = await client.post(AUTH_REFRESH_URL)
    assert refreshed.status_code == 200
    assert "access_token" in refreshed.json()

    # Subsequent Google login reuses the same user without creating a duplicate.
    second = await client.post(AUTH_GOOGLE_URL, json={"credential": "valid-token-2"})
    assert second.status_code == 200
    second_me = await client.get(
        AUTH_ME_URL,
        headers={"Authorization": f"Bearer {second.json()['access_token']}"},
    )
    assert second_me.json()["id"] == me_data["id"]

    async with UnitOfWork() as uow:
        stored = await uow.usuarios.get_by_id(me_data["id"])
        assert stored is not None
        assert stored.password_hash is None
        assert stored.google_sub == "google-sub-123"

    # Local password login must fail with generic 401 for OAuth-only accounts.
    local_login = await client.post(
        AUTH_LOGIN_URL,
        json={"email": "grace@example.com", "password": "AnyPassword123"},
    )
    assert local_login.status_code == 401
    assert local_login.json()["detail"] == "Invalid email or password"

    # Changing password or email with current password returns 400 oauth-no-password (never 500).
    pw_change = await client.post(
        USERS_PASSWORD_URL,
        headers={"Authorization": f"Bearer {access_token}"},
        json={"current_password": "AnyPassword123", "new_password": "NewPassword123"},
    )
    assert pw_change.status_code == 400
    assert pw_change.json()["type"] == "urn:foodstore:error:oauth-no-password"

    email_change = await client.patch(
        USERS_ME_URL,
        headers={"Authorization": f"Bearer {access_token}"},
        json={
            "nombre": "Grace",
            "apellido": "Hopper",
            "email": "grace.new@example.com",
            "current_password": "AnyPassword123",
        },
    )
    assert email_change.status_code == 400
    assert email_change.json()["type"] == "urn:foodstore:error:oauth-no-password"


@pytest.mark.asyncio
async def test_google_login_auto_links_existing_local_account(client, monkeypatch):
    user_id = await seed_user(email="ada@example.com", password="LocalPassword123")
    _set_google_client_id(monkeypatch, "test-client-id.apps.googleusercontent.com")

    async def valid_claims(credential: str, client_id: str) -> dict:
        return {
            "sub": "google-sub-ada",
            "email": "ada@example.com",
            "email_verified": True,
            "given_name": "Ada",
            "family_name": "Lovelace",
        }

    monkeypatch.setattr("app.modules.auth.service._verify_google_id_token", valid_claims)

    resp = await client.post(AUTH_GOOGLE_URL, json={"credential": "valid-ada"})
    assert resp.status_code == 200
    me_resp = await client.get(
        AUTH_ME_URL,
        headers={"Authorization": f"Bearer {resp.json()['access_token']}"},
    )
    assert me_resp.json()["id"] == user_id

    async with UnitOfWork() as uow:
        stored = await uow.usuarios.get_by_id(user_id)
        assert stored is not None
        assert stored.google_sub == "google-sub-ada"
        assert stored.password_hash is not None

    # Local password still works after linking.
    local = await client.post(
        AUTH_LOGIN_URL,
        json={"email": "ada@example.com", "password": "LocalPassword123"},
    )
    assert local.status_code == 200

    # Different google_sub for same email is rejected with 409.
    async def other_sub(credential: str, client_id: str) -> dict:
        return {
            "sub": "google-sub-other",
            "email": "ada@example.com",
            "email_verified": True,
        }

    monkeypatch.setattr("app.modules.auth.service._verify_google_id_token", other_sub)
    conflict = await client.post(AUTH_GOOGLE_URL, json={"credential": "other-sub"})
    assert conflict.status_code == 409
    assert conflict.json()["type"] == "urn:foodstore:error:google-account-conflict"


@pytest.mark.asyncio
async def test_google_login_respects_deactivated_and_deleted_accounts(client, monkeypatch):
    disabled_id = await seed_user(email="disabled@example.com", password="LocalPassword123")
    deleted_id = await seed_user(email="deleted@example.com", password="LocalPassword123")
    async with UnitOfWork() as uow:
        disabled = await uow.usuarios.get_by_id(disabled_id)
        deleted = await uow.usuarios.get_by_id(deleted_id)
        assert disabled is not None and deleted is not None
        await uow.usuarios.update(disabled, {"activo": False})
        await uow.usuarios.soft_delete(deleted)

    _set_google_client_id(monkeypatch, "test-client-id.apps.googleusercontent.com")

    async def disabled_claims(credential: str, client_id: str) -> dict:
        return {
            "sub": "google-sub-disabled",
            "email": "disabled@example.com",
            "email_verified": True,
        }

    monkeypatch.setattr("app.modules.auth.service._verify_google_id_token", disabled_claims)
    res_disabled = await client.post(AUTH_GOOGLE_URL, json={"credential": "tok"})
    assert res_disabled.status_code == 403
    assert res_disabled.json()["detail"] == "Cuenta desactivada"

    async def deleted_claims(credential: str, client_id: str) -> dict:
        return {
            "sub": "google-sub-deleted",
            "email": "deleted@example.com",
            "email_verified": True,
        }

    monkeypatch.setattr("app.modules.auth.service._verify_google_id_token", deleted_claims)
    res_deleted = await client.post(AUTH_GOOGLE_URL, json={"credential": "tok"})
    assert res_deleted.status_code == 401
