from __future__ import annotations

from datetime import datetime, timezone

import pytest

from tests.modules.admin.conftest import ADMIN_BASE, auth_headers
from tests.modules.admin.helpers import seed_admin_user

ITEM_FIELDS = {"id", "nombre", "apellido", "email", "roles", "activo", "created_at"}


def _dt(day: int, hour: int = 12) -> datetime:
    return datetime(2026, 1, day, hour, 0, 0, tzinfo=timezone.utc)


@pytest.mark.asyncio
async def test_openapi_registers_the_admin_users_path(client):
    response = await client.get("/openapi.json")

    assert response.status_code == 200
    paths = response.json()["paths"]
    assert "get" in paths[ADMIN_BASE]


@pytest.mark.asyncio
async def test_listing_returns_paginated_users_with_roles_status_and_dates(client):
    admin_id = await seed_admin_user(email="admin@example.com", created_at=_dt(1))
    active_id = await seed_admin_user(
        email="active@example.com",
        roles=("CLIENT",),
        created_at=_dt(2),
        nombre="Active",
    )
    inactive_id = await seed_admin_user(
        email="inactive@example.com",
        roles=("CLIENT", "STOCK"),
        activo=False,
        created_at=_dt(3),
        nombre="Inactive",
    )
    await seed_admin_user(
        email="deleted@example.com",
        roles=("CLIENT",),
        deleted=True,
        created_at=_dt(4),
    )

    response = await client.get(
        ADMIN_BASE,
        headers=auth_headers(admin_id, "admin@example.com"),
    )

    assert response.status_code == 200
    body = response.json()
    assert body["skip"] == 0
    assert body["limit"] == 20
    assert body["total"] == 3
    assert [item["id"] for item in body["items"]] == [inactive_id, active_id, admin_id]
    for item in body["items"]:
        assert set(item) == ITEM_FIELDS
        assert "password_hash" not in item

    by_id = {item["id"]: item for item in body["items"]}
    assert by_id[inactive_id]["roles"] == ["CLIENT", "STOCK"]
    assert by_id[inactive_id]["activo"] is False
    assert by_id[active_id]["activo"] is True
    assert by_id[active_id]["roles"] == ["CLIENT"]
    assert by_id[admin_id]["roles"] == ["ADMIN"]
    assert by_id[admin_id]["email"] == "admin@example.com"

    paged = await client.get(
        f"{ADMIN_BASE}?skip=1&limit=2",
        headers=auth_headers(admin_id, "admin@example.com"),
    )
    assert paged.status_code == 200
    paged_body = paged.json()
    assert paged_body["skip"] == 1
    assert paged_body["limit"] == 2
    assert paged_body["total"] == 3
    assert [item["id"] for item in paged_body["items"]] == [active_id, admin_id]


@pytest.mark.asyncio
async def test_listing_searches_by_name_or_email_case_insensitively(client):
    admin_id = await seed_admin_user(email="admin@example.com")
    ada_id = await seed_admin_user(
        email="ada@example.com", nombre="Ada", apellido="Lovelace", roles=("CLIENT",)
    )
    grace_id = await seed_admin_user(
        email="grace@example.com", nombre="Grace", apellido="Hopper", roles=("CLIENT",)
    )

    by_name = await client.get(
        f"{ADMIN_BASE}?busqueda=ADA",
        headers=auth_headers(admin_id, "admin@example.com"),
    )
    by_email = await client.get(
        f"{ADMIN_BASE}?busqueda=grace@",
        headers=auth_headers(admin_id, "admin@example.com"),
    )

    assert by_name.status_code == 200
    name_body = by_name.json()
    assert [item["id"] for item in name_body["items"]] == [ada_id]
    assert name_body["total"] == 1
    assert by_email.status_code == 200
    email_body = by_email.json()
    assert [item["id"] for item in email_body["items"]] == [grace_id]
    assert email_body["total"] == 1


@pytest.mark.asyncio
async def test_listing_filters_by_role_and_reports_filtered_total(client):
    admin_id = await seed_admin_user(email="admin@example.com")
    stock_id = await seed_admin_user(email="stock@example.com", roles=("STOCK",))
    both_id = await seed_admin_user(email="both@example.com", roles=("STOCK", "PEDIDOS"))
    await seed_admin_user(email="client@example.com", roles=("CLIENT",))

    response = await client.get(
        f"{ADMIN_BASE}?rol=STOCK",
        headers=auth_headers(admin_id, "admin@example.com"),
    )

    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 2
    assert {item["id"] for item in body["items"]} == {stock_id, both_id}
    assert len(body["items"]) == 2


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "query, field",
    [
        ("rol=SUPER", "query.rol"),
        ("limit=0", "query.limit"),
        ("limit=101", "query.limit"),
        ("skip=-1", "query.skip"),
    ],
)
async def test_listing_rejects_invalid_query_parameters_with_400(client, query, field):
    admin_id = await seed_admin_user(email="admin@example.com")

    response = await client.get(
        f"{ADMIN_BASE}?{query}",
        headers=auth_headers(admin_id, "admin@example.com"),
    )

    assert response.status_code == 400
    assert response.headers["content-type"].startswith("application/problem+json")
    body = response.json()
    assert body["status"] == 400
    assert field in {error["field"] for error in body["errors"]}


@pytest.mark.asyncio
async def test_listing_requires_a_valid_token(client):
    anonymous = await client.get(ADMIN_BASE)
    invalid = await client.get(ADMIN_BASE, headers={"Authorization": "Bearer not-a-token"})

    assert anonymous.status_code == 401
    assert anonymous.headers["www-authenticate"] == "Bearer"
    assert invalid.status_code == 401


@pytest.mark.asyncio
@pytest.mark.parametrize("role", ["CLIENT", "STOCK", "PEDIDOS"])
async def test_listing_is_forbidden_for_non_admin_roles(client, role):
    user_id = await seed_admin_user(email=f"{role.lower()}@example.com", roles=(role,))

    response = await client.get(
        ADMIN_BASE,
        headers=auth_headers(user_id, f"{role.lower()}@example.com", roles=(role,)),
    )

    assert response.status_code == 403
    assert response.headers["content-type"].startswith("application/problem+json")


@pytest.mark.asyncio
async def test_listing_is_allowed_for_admin(client):
    admin_id = await seed_admin_user(email="admin@example.com")

    response = await client.get(
        ADMIN_BASE,
        headers=auth_headers(admin_id, "admin@example.com"),
    )

    assert response.status_code == 200
