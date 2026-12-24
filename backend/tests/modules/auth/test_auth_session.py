import pytest

from sqlalchemy import func, select

from app.core.uow import UnitOfWork
from app.modules.refreshtokens.model import RefreshToken
from tests.modules.auth.conftest import AUTH_BASE
from tests.modules.auth.helpers import register_payload, seed_role, seed_user


def _problem(response) -> dict:
    assert response.headers["content-type"].startswith("application/problem+json")
    return response.json()


def _bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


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
    assert body["refresh_token"]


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
    first_refresh = login.json()["refresh_token"]

    rotated = await client.post(f"{AUTH_BASE}/refresh", json={"refresh_token": first_refresh})

    assert rotated.status_code == 200
    second_refresh = rotated.json()["refresh_token"]
    assert second_refresh != first_refresh

    reused = await client.post(f"{AUTH_BASE}/refresh", json={"refresh_token": first_refresh})

    assert reused.status_code == 401
    assert reused.headers["www-authenticate"] == "Bearer"
    assert _problem(reused)["status"] == 401


@pytest.mark.asyncio
async def test_replay_revokes_every_active_token(client):
    await seed_role()
    await seed_user(email="ada@example.com")

    login = await client.post(
        f"{AUTH_BASE}/login",
        json={"email": "ada@example.com", "password": "Secret123"},
    )
    first_refresh = login.json()["refresh_token"]

    rotated = await client.post(f"{AUTH_BASE}/refresh", json={"refresh_token": first_refresh})
    second_refresh = rotated.json()["refresh_token"]

    # Presenting the already-rotated token is a replay.
    replay = await client.post(f"{AUTH_BASE}/refresh", json={"refresh_token": first_refresh})
    assert replay.status_code == 401

    # The replay revoked the newest token as well, so even it no longer works.
    after_replay = await client.post(f"{AUTH_BASE}/refresh", json={"refresh_token": second_refresh})
    assert after_replay.status_code == 401


@pytest.mark.asyncio
async def test_logout_revokes_the_refresh_token_and_returns_204(client):
    await seed_role()
    await seed_user(email="ada@example.com")

    login = await client.post(
        f"{AUTH_BASE}/login",
        json={"email": "ada@example.com", "password": "Secret123"},
    )
    tokens = login.json()

    logout = await client.post(
        f"{AUTH_BASE}/logout",
        json={"refresh_token": tokens["refresh_token"]},
        headers=_bearer(tokens["access_token"]),
    )

    assert logout.status_code == 204
    assert logout.content == b""

    refresh = await client.post(
        f"{AUTH_BASE}/refresh",
        json={"refresh_token": tokens["refresh_token"]},
    )
    assert refresh.status_code == 401


@pytest.mark.asyncio
async def test_logout_requires_a_bearer_token(client):
    response = await client.post(
        f"{AUTH_BASE}/logout",
        json={"refresh_token": "some-token"},
    )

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
    current_refresh = login.json()["refresh_token"]

    for _ in range(3):
        rotated = await client.post(
            f"{AUTH_BASE}/refresh",
            json={"refresh_token": current_refresh},
        )
        assert rotated.status_code == 200
        current_refresh = rotated.json()["refresh_token"]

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

    # Logout with the returned token leaves zero active tokens (no orphan leaked).
    logout = await client.post(
        f"{AUTH_BASE}/logout",
        json={"refresh_token": current_refresh},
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
