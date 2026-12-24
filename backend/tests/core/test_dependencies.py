from datetime import datetime, timedelta, timezone

import jwt
import pytest
from fastapi import APIRouter, Depends
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text

from app.core.config import get_settings
from app.core.security import create_access_token
from app.core.uow import UnitOfWork
from app.main import create_app
from app.modules.usuarios.model import Rol, Usuario, UsuarioRol
from app.shared.dependencies import get_current_user, get_optional_current_user, require_role
from tests.support import TEST_ADMIN_PASSWORD_HASH

pytestmark = pytest.mark.usefixtures("clean_tables")


def _set_env(monkeypatch, database_url: str):
    monkeypatch.setenv("DATABASE_URL", database_url)
    monkeypatch.setenv("SECRET_KEY", "s" * 64)
    monkeypatch.setenv("CORS_ORIGINS", "http://localhost:5173")
    monkeypatch.setenv("ACCESS_TOKEN_EXPIRE_MINUTES", "30")
    monkeypatch.setenv("JWT_ISSUER", "food-store-api")
    monkeypatch.setenv("JWT_AUDIENCE", "food-store-client")
    get_settings.cache_clear()


async def _seed_user(*, email: str, roles: list[str], activo: bool = True) -> int:
    async with UnitOfWork() as uow:
        for code in roles:
            if await uow.roles.get_by_id(code) is None:
                await uow.roles.create(Rol(codigo=code, descripcion=code))
        user = await uow.usuarios.create(
            Usuario(
                nombre="Test",
                apellido="User",
                email=email,
                password_hash=TEST_ADMIN_PASSWORD_HASH,
                activo=activo,
            )
        )
        for code in roles:
            await uow.usuarios_roles.create(UsuarioRol(usuario_id=user.id, rol_codigo=code))
        return user.id


@pytest.mark.asyncio
async def test_missing_header_returns_401_not_403(monkeypatch, settings):
    _set_env(monkeypatch, settings.TEST_DATABASE_URL)

    app = create_app()
    router = APIRouter()

    @router.get("/protected")
    async def protected(user=Depends(get_current_user)):
        return {"ok": True}

    app.include_router(router, prefix="/api/v1")
    transport = ASGITransport(app=app, raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        res = await client.get("/api/v1/protected")
    assert res.status_code == 401
    assert res.headers.get("www-authenticate", "").lower().startswith("bearer")
    body = res.json()
    assert body["status"] == 401


@pytest.mark.asyncio
async def test_valid_token_with_sufficient_role_returns_200(monkeypatch, settings):
    _set_env(monkeypatch, settings.TEST_DATABASE_URL)

    user_id = await _seed_user(email="admin-role@example.com", roles=["ADMIN"])
    token = create_access_token(subject=str(user_id), email="admin-role@example.com", roles=["ADMIN"])

    app = create_app()
    router = APIRouter()

    @router.get("/admin-only")
    async def admin_only(user=Depends(require_role(["ADMIN"]))):
        return {"id": user.id}

    app.include_router(router, prefix="/api/v1")
    transport = ASGITransport(app=app, raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        res = await client.get("/api/v1/admin-only", headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 200
    assert res.json()["id"] == user_id


@pytest.mark.asyncio
async def test_expired_token_returns_401_with_an_expired_detail(monkeypatch, settings):
    _set_env(monkeypatch, settings.TEST_DATABASE_URL)

    now = datetime.now(timezone.utc)
    expired = jwt.encode(
        {
            "sub": "1",
            "email": "expired@example.com",
            "roles": ["ADMIN"],
            "iat": now - timedelta(minutes=31),
            "exp": now - timedelta(minutes=1),
            "jti": "expired-jti",
            "iss": "food-store-api",
            "aud": "food-store-client",
        },
        "s" * 64,
        algorithm="HS256",
    )

    app = create_app()
    router = APIRouter()

    @router.get("/protected")
    async def protected(user=Depends(get_current_user)):
        return {"ok": True}

    app.include_router(router, prefix="/api/v1")
    transport = ASGITransport(app=app, raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        res = await client.get("/api/v1/protected", headers={"Authorization": f"Bearer {expired}"})

    assert res.status_code == 401
    assert res.headers.get("www-authenticate", "").lower().startswith("bearer")
    body = res.json()
    assert body["status"] == 401
    assert body["detail"] == "Token expired"


@pytest.mark.asyncio
async def test_invalid_signature_returns_401_with_an_invalid_detail(monkeypatch, settings):
    _set_env(monkeypatch, settings.TEST_DATABASE_URL)

    now = datetime.now(timezone.utc)
    forged = jwt.encode(
        {
            "sub": "1",
            "email": "forged@example.com",
            "roles": ["ADMIN"],
            "iat": now,
            "exp": now + timedelta(minutes=30),
            "jti": "forged-jti",
            "iss": "food-store-api",
            "aud": "food-store-client",
        },
        "x" * 64,
        algorithm="HS256",
    )

    app = create_app()
    router = APIRouter()

    @router.get("/protected")
    async def protected(user=Depends(get_current_user)):
        return {"ok": True}

    app.include_router(router, prefix="/api/v1")
    transport = ASGITransport(app=app, raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        res = await client.get("/api/v1/protected", headers={"Authorization": f"Bearer {forged}"})

    assert res.status_code == 401
    assert res.headers.get("www-authenticate", "").lower().startswith("bearer")
    body = res.json()
    assert body["status"] == 401
    assert body["detail"] == "Invalid token"


@pytest.mark.asyncio
async def test_revoking_role_in_db_blocks_access(monkeypatch, settings):
    _set_env(monkeypatch, settings.TEST_DATABASE_URL)

    user_id = await _seed_user(email="revoke@example.com", roles=["ADMIN"])
    token = create_access_token(subject=str(user_id), email="revoke@example.com", roles=["ADMIN"])

    # revoke in DB
    async with UnitOfWork() as uow:
        await uow.session.execute(
            text("DELETE FROM usuarios_roles WHERE usuario_id=:id AND rol_codigo='ADMIN'"),
            {"id": user_id},
        )

    app = create_app()
    router = APIRouter()

    @router.get("/admin-only")
    async def admin_only(user=Depends(require_role(["ADMIN"]))):
        return {"id": user.id}

    app.include_router(router, prefix="/api/v1")
    transport = ASGITransport(app=app, raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        res = await client.get("/api/v1/admin-only", headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 403
    assert res.json()["status"] == 403


@pytest.mark.asyncio
async def test_deactivated_user_token_returns_401_on_get_current_user(monkeypatch, settings):
    _set_env(monkeypatch, settings.TEST_DATABASE_URL)

    user_id = await _seed_user(email="deact@example.com", roles=["ADMIN"])
    token = create_access_token(subject=str(user_id), email="deact@example.com", roles=["ADMIN"])

    async with UnitOfWork() as uow:
        user = await uow.usuarios.get_by_id(user_id)
        await uow.usuarios.update(user, {"activo": False})

    app = create_app()
    router = APIRouter()

    @router.get("/protected")
    async def protected(user=Depends(get_current_user)):
        return {"ok": True}

    app.include_router(router, prefix="/api/v1")
    transport = ASGITransport(app=app, raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        res = await client.get("/api/v1/protected", headers={"Authorization": f"Bearer {token}"})

    assert res.status_code == 401
    assert res.headers.get("www-authenticate") == "Bearer"
    body = res.json()
    assert body["status"] == 401
    assert body["detail"] == "Cuenta desactivada"


@pytest.mark.asyncio
async def test_deactivated_user_token_returns_401_on_get_optional_current_user(monkeypatch, settings):
    _set_env(monkeypatch, settings.TEST_DATABASE_URL)

    user_id = await _seed_user(email="deact-opt@example.com", roles=["STOCK"])
    token = create_access_token(subject=str(user_id), email="deact-opt@example.com", roles=["STOCK"])
    expired_token = create_access_token(
        subject=str(user_id),
        email="deact-opt@example.com",
        roles=["STOCK"],
        expires_minutes=-5,
    )

    async with UnitOfWork() as uow:
        user = await uow.usuarios.get_by_id(user_id)
        await uow.usuarios.update(user, {"activo": False})

    app = create_app()
    router = APIRouter()

    @router.get("/optional")
    async def optional(user=Depends(get_optional_current_user)):
        return {"authenticated": user is not None}

    app.include_router(router, prefix="/api/v1")
    transport = ASGITransport(app=app, raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        anon = await client.get("/api/v1/optional")
        deactivated = await client.get("/api/v1/optional", headers={"Authorization": f"Bearer {token}"})
        expired = await client.get("/api/v1/optional", headers={"Authorization": f"Bearer {expired_token}"})
        invalid = await client.get("/api/v1/optional", headers={"Authorization": "Bearer not-a-token"})
        malformed = await client.get("/api/v1/optional", headers={"Authorization": "Basic abc"})

    assert anon.status_code == 200
    assert anon.json() == {"authenticated": False}
    for res in (deactivated, expired, invalid, malformed):
        assert res.status_code == 401
        assert res.headers.get("www-authenticate") == "Bearer"
    assert deactivated.json()["detail"] == "Cuenta desactivada"
