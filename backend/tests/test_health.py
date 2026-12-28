from __future__ import annotations

import httpx
import pytest

from app import main as main_module


@pytest.mark.asyncio
async def test_health_liveness_returns_ok(db_engine):
    app = main_module.create_app()
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://testserver",
    ) as client:
        response = await client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


@pytest.mark.asyncio
async def test_health_ready_returns_ok_when_db_is_reachable(db_engine):
    app = main_module.create_app()
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://testserver",
    ) as client:
        response = await client.get("/health/ready")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}


@pytest.mark.asyncio
async def test_health_ready_returns_503_problem_json_when_db_fails(monkeypatch):
    async def fail_check() -> None:
        raise RuntimeError("connection refused")

    monkeypatch.setattr(main_module, "check_database_ready", fail_check)
    app = main_module.create_app()
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://testserver",
    ) as client:
        response = await client.get("/health/ready")

    assert response.status_code == 503
    assert response.headers["content-type"].startswith("application/problem+json")
    body = response.json()
    assert body["status"] == 503
    assert body["type"] == "urn:foodstore:error:service-unavailable"
    assert "connection refused" not in body["detail"]
