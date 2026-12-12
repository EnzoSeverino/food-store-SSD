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
