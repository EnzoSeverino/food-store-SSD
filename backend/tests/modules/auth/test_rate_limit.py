from __future__ import annotations

import pytest

from app.core.rate_limit import limiter
from tests.modules.auth.conftest import AUTH_BASE, make_client
from tests.modules.auth.helpers import register_payload, seed_role, seed_user


async def _login(client, email: str = "ada@example.com", password: str = "Secret123"):
    return await client.post(
        f"{AUTH_BASE}/login",
        json={"email": email, "password": password},
    )


@pytest.mark.asyncio
async def test_sixth_login_from_the_same_ip_is_rate_limited(client):
    await seed_role()
    await seed_user(email="ada@example.com")

    for attempt in range(5):
        response = await _login(client)
        assert response.status_code == 200, f"attempt {attempt + 1} should pass"

    blocked = await _login(client)

    assert blocked.status_code == 429
    assert blocked.headers["Retry-After"] == "900"
    assert blocked.headers["content-type"].startswith("application/problem+json")
    body = blocked.json()
    assert body["status"] == 429
    assert body["type"] == "urn:foodstore:error:rate-limit"


@pytest.mark.asyncio
async def test_fourth_register_from_the_same_ip_is_rate_limited(client):
    await seed_role()

    for index in range(3):
        response = await client.post(
            f"{AUTH_BASE}/register",
            json=register_payload(email=f"user{index}@example.com"),
        )
        assert response.status_code == 201, f"register {index + 1} should pass"

    blocked = await client.post(
        f"{AUTH_BASE}/register",
        json=register_payload(email="blocked@example.com"),
    )

    assert blocked.status_code == 429
    assert blocked.headers["Retry-After"] == "3600"
    body = blocked.json()
    assert body["status"] == 429
    assert body["type"] == "urn:foodstore:error:rate-limit"


@pytest.mark.asyncio
async def test_one_ip_exhausting_login_does_not_affect_another(client, auth_app):
    await seed_role()
    await seed_user(email="ada@example.com")

    for _ in range(6):
        await _login(client)
    assert (await _login(client)).status_code == 429

    async with make_client(auth_app, ip="10.20.30.40") as other_client:
        response = await _login(other_client)

    assert response.status_code == 200


@pytest.mark.asyncio
async def test_resetting_the_limiter_restores_the_quota(client):
    await seed_role()
    await seed_user(email="ada@example.com")

    for _ in range(6):
        await _login(client)
    assert (await _login(client)).status_code == 429

    limiter.reset()

    assert (await _login(client)).status_code == 200


@pytest.mark.asyncio
async def test_31st_refresh_from_the_same_ip_is_rate_limited(client):
    await seed_role()
    await seed_user(email="ada@example.com")

    login = await _login(client)
    assert login.status_code == 200
    current_refresh = login.cookies["refresh_token"]

    for attempt in range(30):
        client.cookies.clear()
        client.cookies.set("refresh_token", current_refresh, path="/api/v1/auth")
        response = await client.post(f"{AUTH_BASE}/refresh")
        assert response.status_code == 200, f"refresh {attempt + 1} should pass"
        current_refresh = response.cookies["refresh_token"]

    client.cookies.clear()
    client.cookies.set("refresh_token", current_refresh, path="/api/v1/auth")
    blocked = await client.post(f"{AUTH_BASE}/refresh")

    assert blocked.status_code == 429
    assert blocked.headers["Retry-After"] == "60"
    assert blocked.headers["content-type"].startswith("application/problem+json")
    body = blocked.json()
    assert body["status"] == 429
    assert body["type"] == "urn:foodstore:error:rate-limit"
