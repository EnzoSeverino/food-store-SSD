from __future__ import annotations

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient

from app.core.config import get_settings
from app.core.database import reset_database_state
from app.core.rate_limit import limiter
from app.core.security import create_access_token
from app.main import create_app

PRODUCTS_BASE = "/api/v1/productos"
CATEGORIES_BASE = "/api/v1/categorias"
INGREDIENTS_BASE = "/api/v1/ingredientes"


@pytest.fixture
def productos_app(monkeypatch, settings):
    monkeypatch.setenv("DATABASE_URL", settings.TEST_DATABASE_URL)
    monkeypatch.setenv("SECRET_KEY", settings.SECRET_KEY)
    monkeypatch.setenv("CORS_ORIGINS", "http://localhost:5173")
    monkeypatch.setenv("ACCESS_TOKEN_EXPIRE_MINUTES", "30")
    monkeypatch.setenv("REFRESH_TOKEN_EXPIRE_DAYS", "7")
    get_settings.cache_clear()
    reset_database_state()
    limiter.reset()
    try:
        yield create_app()
    finally:
        limiter.reset()


def make_client(app, ip: str = "127.0.0.1") -> AsyncClient:
    transport = ASGITransport(app=app, raise_app_exceptions=False, client=(ip, 12345))
    return AsyncClient(transport=transport, base_url="http://test")


@pytest_asyncio.fixture
async def client(productos_app):
    async with make_client(productos_app) as api_client:
        yield api_client


def auth_headers(user_id: int, email: str, roles: tuple[str, ...] = ("STOCK",)) -> dict[str, str]:
    token = create_access_token(subject=str(user_id), email=email, roles=list(roles))
    return {"Authorization": f"Bearer {token}"}
