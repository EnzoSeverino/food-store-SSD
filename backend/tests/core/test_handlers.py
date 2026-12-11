import pytest
from fastapi import APIRouter, Request
from httpx import ASGITransport, AsyncClient
from pydantic import BaseModel, ConfigDict, StrictInt

from app.core.config import get_settings
from app.main import create_app, limiter
from app.shared.errors import NotFoundError
from app.shared.schemas import BaseSchema


def _set_env(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "postgresql://user:pass@localhost:5432/foodstore")
    monkeypatch.setenv("SECRET_KEY", "x" * 64)
    monkeypatch.setenv("CORS_ORIGINS", "http://localhost:5173")
    get_settings.cache_clear()


def _problem_assertions(data: dict, *, status: int):
    assert data["status"] == status
    assert isinstance(data["type"], str) and data["type"].startswith("urn:foodstore:error:")
    assert isinstance(data["title"], str)
    assert isinstance(data["detail"], str)
    assert "instance" in data


@pytest.mark.asyncio
async def test_app_error_returns_problem_json(monkeypatch):
    _set_env(monkeypatch)
    app = create_app()
    router = APIRouter()

    @router.get("/boom")
    async def boom():
        raise NotFoundError("missing")

    app.include_router(router, prefix="/api/v1")

    transport = ASGITransport(app=app, raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        res = await client.get("/api/v1/boom")
    assert res.status_code == 404
    assert res.headers["content-type"].startswith("application/problem+json")
    _problem_assertions(res.json(), status=404)


class Body(BaseSchema):
    count: StrictInt
    name: str


@pytest.mark.asyncio
async def test_validation_error_returns_400_with_field_paths(monkeypatch):
    _set_env(monkeypatch)
    app = create_app()
    router = APIRouter()

    @router.post("/items")
    async def create_item(body: Body):
        return {"ok": True}

    app.include_router(router, prefix="/api/v1")
    transport = ASGITransport(app=app, raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        res = await client.post("/api/v1/items", json={"count": "37"})
    assert res.status_code == 400
    assert res.headers["content-type"].startswith("application/problem+json")
    data = res.json()
    _problem_assertions(data, status=400)
    fields = {e["field"] for e in data["errors"]}
    # missing 'name' and invalid 'count' should be reported with dotted paths
    assert "body.name" in fields
    assert "body.count" in fields


@pytest.mark.asyncio
async def test_unknown_route_returns_problem_404(monkeypatch):
    _set_env(monkeypatch)
    app = create_app()
    transport = ASGITransport(app=app, raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        res = await client.get("/api/v1/nope")
    assert res.status_code == 404
    assert res.headers["content-type"].startswith("application/problem+json")
    _problem_assertions(res.json(), status=404)


@pytest.mark.asyncio
async def test_unhandled_exception_returns_generic_500(monkeypatch):
    _set_env(monkeypatch)
    app = create_app()
    router = APIRouter()

    @router.get("/explode")
    async def explode():
        raise RuntimeError("secret-db-details")

    app.include_router(router, prefix="/api/v1")
    transport = ASGITransport(app=app, raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        res = await client.get("/api/v1/explode")
    assert res.status_code == 500
    assert res.headers["content-type"].startswith("application/problem+json")
    data = res.json()
    _problem_assertions(data, status=500)
    assert "secret-db-details" not in str(data)


@pytest.mark.asyncio
async def test_rate_limit_returns_429_problem(monkeypatch):
    _set_env(monkeypatch)
    app = create_app()
    router = APIRouter()

    @router.get("/limited")
    @limiter.limit("2/minute")
    async def limited(request: Request):
        return {"ok": True}

    app.include_router(router, prefix="/api/v1")
    transport = ASGITransport(app=app, raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        assert (await client.get("/api/v1/limited")).status_code == 200
        assert (await client.get("/api/v1/limited")).status_code == 200
        res = await client.get("/api/v1/limited")
    assert res.status_code == 429
    assert res.headers["content-type"].startswith("application/problem+json")
    assert "retry-after" in {k.lower() for k in res.headers.keys()}
    _problem_assertions(res.json(), status=429)
