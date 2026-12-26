import pytest

from tests.modules.auth.conftest import AUTH_BASE


@pytest.mark.asyncio
async def test_openapi_lists_the_five_auth_routes(client):
    response = await client.get("/openapi.json")

    assert response.status_code == 200
    paths = response.json()["paths"]

    expected = {
        f"{AUTH_BASE}/register": "post",
        f"{AUTH_BASE}/login": "post",
        f"{AUTH_BASE}/refresh": "post",
        f"{AUTH_BASE}/logout": "post",
        f"{AUTH_BASE}/me": "get",
    }
    for path, method in expected.items():
        assert path in paths, f"missing {path}"
        assert method in paths[path], f"missing {method.upper()} {path}"


@pytest.mark.asyncio
async def test_register_sanitizes_html_and_control_chars_and_rejects_short_after_clean(client):
    from tests.modules.auth.helpers import register_payload, seed_role

    await seed_role()
    ok = await client.post(
        f"{AUTH_BASE}/register",
        json=register_payload(nombre="<b>Ada</b>\x00", apellido="Mac & Cheese\u202e"),
    )
    assert ok.status_code == 201
    me = await client.get(
        f"{AUTH_BASE}/me",
        headers={"Authorization": f"Bearer {ok.json()['access_token']}"},
    )
    assert me.status_code == 200
    assert me.json()["nombre"] == "Ada"
    assert me.json()["apellido"] == "Mac & Cheese"

    too_short = await client.post(
        f"{AUTH_BASE}/register",
        json=register_payload(email="short@example.com", nombre="<b>a</b>"),
    )
    assert too_short.status_code == 400


@pytest.mark.asyncio
async def test_concurrent_duplicate_register_returns_201_and_409(client):
    import asyncio

    from tests.modules.auth.helpers import register_payload, seed_role

    await seed_role()
    payload = register_payload(email="race@example.com")
    r1, r2 = await asyncio.gather(
        client.post(f"{AUTH_BASE}/register", json=payload),
        client.post(f"{AUTH_BASE}/register", json=payload),
    )
    assert sorted([r1.status_code, r2.status_code]) == [201, 409]
