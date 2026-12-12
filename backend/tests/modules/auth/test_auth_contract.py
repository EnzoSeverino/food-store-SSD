import pytest

from tests.modules.auth.conftest import AUTH_BASE
from tests.modules.auth.helpers import register_payload, seed_role


def _assert_problem(payload: dict, *, status: int) -> None:
    assert payload["status"] == status
    assert payload["type"].startswith("urn:foodstore:error:")
    assert isinstance(payload["title"], str) and payload["title"]
    assert isinstance(payload["detail"], str) and payload["detail"]
    assert payload["instance"] == f"{AUTH_BASE}/register"


@pytest.mark.asyncio
async def test_duplicate_email_returns_409_problem(client):
    await seed_role()

    first = await client.post(f"{AUTH_BASE}/register", json=register_payload())
    assert first.status_code == 201

    second = await client.post(
        f"{AUTH_BASE}/register",
        json=register_payload(nombre="Grace", email="ADA@example.com"),
    )

    assert second.status_code == 409
    assert second.headers["content-type"].startswith("application/problem+json")
    _assert_problem(second.json(), status=409)


@pytest.mark.asyncio
async def test_short_password_returns_400_with_the_password_field(client):
    await seed_role()

    response = await client.post(f"{AUTH_BASE}/register", json=register_payload(password="short"))

    assert response.status_code == 400
    assert response.headers["content-type"].startswith("application/problem+json")
    body = response.json()
    _assert_problem(body, status=400)
    fields = {error["field"] for error in body["errors"]}
    assert "body.password" in fields


@pytest.mark.asyncio
async def test_unknown_role_field_returns_400(client):
    await seed_role()

    response = await client.post(f"{AUTH_BASE}/register", json=register_payload(rol="ADMIN"))

    assert response.status_code == 400
    body = response.json()
    _assert_problem(body, status=400)
    fields = {error["field"] for error in body["errors"]}
    assert "body.rol" in fields


@pytest.mark.asyncio
async def test_invalid_body_uses_the_problem_envelope(client):
    response = await client.post(
        f"{AUTH_BASE}/register",
        json={"nombre": "A", "email": "not-an-email"},
    )

    assert response.status_code == 400
    assert response.headers["content-type"].startswith("application/problem+json")
    body = response.json()
    _assert_problem(body, status=400)
    assert body["errors"]
