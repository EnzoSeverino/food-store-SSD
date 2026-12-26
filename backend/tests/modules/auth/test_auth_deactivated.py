from __future__ import annotations

import pytest

from app.core.uow import UnitOfWork
from app.modules.auth.service import INVALID_CREDENTIALS_DETAIL
from tests.modules.auth.conftest import AUTH_BASE
from tests.modules.auth.helpers import seed_role, seed_user


async def _deactivate(user_id: int) -> None:
    async with UnitOfWork() as uow:
        stored = await uow.usuarios.get_by_id(user_id)
        await uow.usuarios.update(stored, {"activo": False})


async def _refresh_token_count() -> int:
    async with UnitOfWork() as uow:
        return await uow.refresh_tokens.count()


@pytest.mark.asyncio
async def test_login_with_valid_credentials_on_deactivated_account_returns_403_without_tokens(client):
    await seed_role()
    user_id = await seed_user(email="ada@example.com", password="Secret123")
    await _deactivate(user_id)

    response = await client.post(
        f"{AUTH_BASE}/login",
        json={"email": "ada@example.com", "password": "Secret123"},
    )

    assert response.status_code == 403
    assert response.headers["content-type"].startswith("application/problem+json")
    body = response.json()
    assert body["status"] == 403
    assert body["detail"] == "Cuenta desactivada"
    assert body["type"].startswith("urn:foodstore:error:")
    assert "access_token" not in body
    assert "refresh_token" not in body
    assert "set-cookie" not in response.headers
    assert await _refresh_token_count() == 0


@pytest.mark.asyncio
async def test_wrong_password_on_deactivated_account_keeps_the_shared_401_detail(client):
    await seed_role()
    user_id = await seed_user(email="ada@example.com", password="Secret123")
    await _deactivate(user_id)

    deactivated_wrong = await client.post(
        f"{AUTH_BASE}/login",
        json={"email": "ada@example.com", "password": "Wrong123"},
    )
    unknown_email = await client.post(
        f"{AUTH_BASE}/login",
        json={"email": "nobody@example.com", "password": "Wrong123"},
    )

    assert deactivated_wrong.status_code == 401
    assert unknown_email.status_code == 401
    assert deactivated_wrong.headers["www-authenticate"] == "Bearer"
    assert deactivated_wrong.json()["detail"] == INVALID_CREDENTIALS_DETAIL
    assert deactivated_wrong.json()["detail"] == unknown_email.json()["detail"]


@pytest.mark.asyncio
async def test_login_on_active_account_is_unchanged(client):
    await seed_role()
    await seed_user(email="ada@example.com", password="Secret123")

    response = await client.post(
        f"{AUTH_BASE}/login",
        json={"email": "ada@example.com", "password": "Secret123"},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["access_token"]
    assert "refresh_token" not in body
    assert body["token_type"] == "bearer"
    assert "refresh_token" in response.cookies


@pytest.mark.asyncio
async def test_deactivated_account_loses_access_to_protected_routes_with_previous_token(client):
    await seed_role()
    user_id = await seed_user(email="ada@example.com", password="Secret123")
    login = await client.post(
        f"{AUTH_BASE}/login",
        json={"email": "ada@example.com", "password": "Secret123"},
    )
    assert login.status_code == 200
    access_token = login.json()["access_token"]

    await _deactivate(user_id)

    me = await client.get(
        f"{AUTH_BASE}/me",
        headers={"Authorization": f"Bearer {access_token}"},
    )
    assert me.status_code == 401
    assert me.headers.get("www-authenticate") == "Bearer"
    body = me.json()
    assert body["status"] == 401
    assert body["detail"] == "Cuenta desactivada"


@pytest.mark.asyncio
async def test_deactivated_account_cannot_refresh_with_previous_token(client):
    from sqlalchemy import func, select

    from app.modules.refreshtokens.model import RefreshToken

    await seed_role()
    user_id = await seed_user(email="ada@example.com", password="Secret123")
    login = await client.post(
        f"{AUTH_BASE}/login",
        json={"email": "ada@example.com", "password": "Secret123"},
    )
    assert login.status_code == 200
    refresh_token = login.cookies["refresh_token"]

    await _deactivate(user_id)

    client.cookies.clear()
    client.cookies.set("refresh_token", refresh_token, path="/api/v1/auth")
    refreshed = await client.post(f"{AUTH_BASE}/refresh")
    assert refreshed.status_code == 401
    assert refreshed.headers.get("www-authenticate") == "Bearer"
    body = refreshed.json()
    assert body["status"] == 401
    assert body["detail"] == "Cuenta desactivada"

    # Transaction rolled back: no new token was persisted and the existing row count is unchanged.
    async with UnitOfWork() as uow:
        total = (
            await uow.session.execute(
                select(func.count()).select_from(RefreshToken).where(RefreshToken.usuario_id == user_id)
            )
        ).scalar_one()
        active = (
            await uow.session.execute(
                select(func.count())
                .select_from(RefreshToken)
                .where(RefreshToken.usuario_id == user_id, RefreshToken.revoked_at.is_(None))
            )
        ).scalar_one()
    assert total == 1
    assert active == 1


@pytest.mark.asyncio
async def test_deactivated_stock_user_token_returns_401_on_productos(client):
    from decimal import Decimal

    from app.modules.productos.model import Producto

    await seed_role("STOCK")
    user_id = await seed_user(email="stock@example.com", password="Secret123", roles=("STOCK",))
    login = await client.post(
        f"{AUTH_BASE}/login",
        json={"email": "stock@example.com", "password": "Secret123"},
    )
    assert login.status_code == 200
    access_token = login.json()["access_token"]

    async with UnitOfWork() as uow:
        active_prod = await uow.productos.create(
            Producto(
                nombre="Milanesa",
                descripcion="Clasica",
                imagen_url="https://example.com/mila.jpg",
                precio_base=Decimal("100.00"),
                stock_cantidad=7,
                disponible=True,
            )
        )
        await uow.productos.create(
            Producto(
                nombre="Oculta",
                descripcion="No disponible",
                imagen_url="https://example.com/oculta.jpg",
                precio_base=Decimal("50.00"),
                stock_cantidad=3,
                disponible=False,
            )
        )

    await _deactivate(user_id)

    res = await client.get(
        "/api/v1/productos",
        headers={"Authorization": f"Bearer {access_token}"},
    )
    assert res.status_code == 401
    assert res.headers.get("www-authenticate") == "Bearer"
    assert res.json()["detail"] == "Cuenta desactivada"

    anon = await client.get("/api/v1/productos")
    assert anon.status_code == 200
    items = anon.json()["items"]
    assert [item["id"] for item in items] == [active_prod.id]
    assert "stock_cantidad" not in items[0]
