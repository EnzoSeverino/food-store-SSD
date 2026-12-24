from __future__ import annotations

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient

from app.core.config import get_settings
from app.core.rate_limit import limiter
from app.core.security import create_access_token
from app.main import create_app
from tests.modules.admin.helpers import seed_admin_user, seed_all_roles


CONFIG_BASE = "/api/v1/admin/configuracion"


@pytest.fixture
def configuracion_app(monkeypatch, settings):
    monkeypatch.setenv("DATABASE_URL", settings.TEST_DATABASE_URL)
    monkeypatch.setenv("SECRET_KEY", settings.SECRET_KEY)
    monkeypatch.setenv("CORS_ORIGINS", "http://localhost:5173")
    monkeypatch.setenv("ACCESS_TOKEN_EXPIRE_MINUTES", "30")
    monkeypatch.setenv("REFRESH_TOKEN_EXPIRE_DAYS", "7")
    get_settings.cache_clear()
    limiter.reset()
    try:
        yield create_app()
    finally:
        limiter.reset()


def make_client(app, ip: str = "127.0.0.1") -> AsyncClient:
    transport = ASGITransport(app=app, raise_app_exceptions=False, client=(ip, 12345))
    return AsyncClient(transport=transport, base_url="http://test")


@pytest_asyncio.fixture
async def client(configuracion_app, clean_tables):
    async with make_client(configuracion_app) as api_client:
        yield api_client


def auth_headers(
    user_id: int,
    email: str,
    roles: tuple[str, ...] = ("ADMIN",),
) -> dict[str, str]:
    token = create_access_token(subject=str(user_id), email=email, roles=list(roles))
    return {"Authorization": f"Bearer {token}"}


async def seed_config_user(
    *,
    email: str,
    roles: tuple[str, ...] = ("ADMIN",),
    nombre: str = "Ada",
    apellido: str = "Lovelace",
    deleted: bool = False,
    session_factory=None,
) -> int:
    return await seed_admin_user(
        email=email,
        roles=roles,
        nombre=nombre,
        apellido=apellido,
        deleted=deleted,
        session_factory=session_factory,
    )


__all__ = [
    "CONFIG_BASE",
    "auth_headers",
    "seed_all_roles",
    "seed_config_user",
]
