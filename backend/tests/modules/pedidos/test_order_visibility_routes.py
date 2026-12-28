from __future__ import annotations

import uuid
from datetime import UTC, datetime

import pytest

from app.core.uow import UnitOfWork
from tests.modules.pedidos.conftest import (
    PEDIDOS_BASE,
    auth_headers,
    create_order,
    create_product,
    seed_catalogs,
    seed_pedido_user,
)

LIST_ITEM_FIELDS = {"id", "estado_codigo", "total", "created_at", "cantidad_items", "cliente_nombre"}


def _email(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}@example.com"


async def _seed_user(
    *,
    roles: tuple[str, ...] = ("CLIENT",),
    nombre: str = "Pedido",
    apellido: str = "Tester",
    prefix: str = "user",
) -> tuple[int, str]:
    email = _email(prefix)
    user_id = await seed_pedido_user(email=email, roles=roles)
    if nombre != "Pedido" or apellido != "Tester":
        async with UnitOfWork() as uow:
            user = await uow.usuarios.get_by_id(user_id, incluir_eliminados=True)
            assert user is not None
            await uow.usuarios.update(user, {"nombre": nombre, "apellido": apellido})
    return user_id, email


async def _set_created_at(pedido_id: int, value: datetime) -> None:
    async with UnitOfWork() as uow:
        pedido = await uow.pedidos.get_by_id(pedido_id)
        assert pedido is not None
        await uow.pedidos.update(pedido, {"created_at": value})


@pytest.mark.asyncio
async def test_client_sees_only_own_orders(client):
    await seed_catalogs()
    alice_id, alice_email = await _seed_user(prefix="alice", nombre="Alice", apellido="Uno")
    bob_id, bob_email = await _seed_user(prefix="bob", nombre="Bob", apellido="Dos")
    product = await create_product("Milanesa", precio="100.00", stock=20)
    alice_order = await create_order(alice_id, items=((product.id, 1),))
    bob_order = await create_order(bob_id, items=((product.id, 2),))

    response = await client.get(
        PEDIDOS_BASE,
        headers=auth_headers(alice_id, alice_email, roles=("CLIENT",)),
    )

    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"items", "total", "skip", "limit"}
    assert body["total"] == 1
    assert [item["id"] for item in body["items"]] == [alice_order.id]
    assert all(set(item) == LIST_ITEM_FIELDS for item in body["items"])
    assert body["items"][0]["cliente_nombre"] == "Alice Uno"
    assert body["items"][0]["cantidad_items"] == 1
    assert bob_order.id != alice_order.id
    assert bob_email


@pytest.mark.asyncio
async def test_manager_and_admin_see_all_orders(client):
    await seed_catalogs()
    alice_id, _ = await _seed_user(prefix="alice")
    bob_id, _ = await _seed_user(prefix="bob")
    manager_id, manager_email = await _seed_user(roles=("PEDIDOS",), prefix="mgr")
    admin_id, admin_email = await _seed_user(roles=("ADMIN",), prefix="admin")
    product = await create_product("Milanesa", precio="100.00", stock=20)
    first = await create_order(alice_id, items=((product.id, 1),))
    second = await create_order(bob_id, items=((product.id, 2),))

    for user_id, email, role in (
        (manager_id, manager_email, "PEDIDOS"),
        (admin_id, admin_email, "ADMIN"),
    ):
        response = await client.get(
            PEDIDOS_BASE,
            headers=auth_headers(user_id, email, roles=(role,)),
        )
        assert response.status_code == 200
        body = response.json()
        assert body["total"] == 2
        assert {item["id"] for item in body["items"]} == {first.id, second.id}


@pytest.mark.asyncio
async def test_stock_role_denied_list_and_unauthenticated_denied(client):
    await seed_catalogs()
    stock_id, stock_email = await _seed_user(roles=("STOCK",), prefix="stock")

    denied = await client.get(
        PEDIDOS_BASE,
        headers=auth_headers(stock_id, stock_email, roles=("STOCK",)),
    )
    assert denied.status_code == 403
    assert "items" not in denied.json()

    denied_own = await client.get(
        PEDIDOS_BASE,
        params={"solo_propios": "true"},
        headers=auth_headers(stock_id, stock_email, roles=("STOCK",)),
    )
    assert denied_own.status_code == 403

    unauthenticated = await client.get(PEDIDOS_BASE)
    assert unauthenticated.status_code == 401


@pytest.mark.asyncio
async def test_solo_propios_scopes_admin_and_pedidos_to_own_orders(client):
    await seed_catalogs()
    alice_id, alice_email = await _seed_user(prefix="alice")
    admin_id, admin_email = await _seed_user(roles=("ADMIN",), prefix="admin")
    manager_id, manager_email = await _seed_user(roles=("PEDIDOS",), prefix="mgr")
    product = await create_product("Milanesa", precio="100.00", stock=20)
    alice_order = await create_order(alice_id, items=((product.id, 1),))
    admin_order = await create_order(admin_id, items=((product.id, 1),))

    # ADMIN sees all orders when solo_propios is omitted or false.
    admin_all = await client.get(
        PEDIDOS_BASE,
        params={"solo_propios": "false"},
        headers=auth_headers(admin_id, admin_email, roles=("ADMIN",)),
    )
    assert admin_all.status_code == 200
    assert {item["id"] for item in admin_all.json()["items"]} == {alice_order.id, admin_order.id}

    # ADMIN sees only own orders when solo_propios=true.
    admin_own = await client.get(
        PEDIDOS_BASE,
        params={"solo_propios": "true"},
        headers=auth_headers(admin_id, admin_email, roles=("ADMIN",)),
    )
    assert admin_own.status_code == 200
    assert admin_own.json()["total"] == 1
    assert [item["id"] for item in admin_own.json()["items"]] == [admin_order.id]

    # PEDIDOS with no own orders gets an empty list when solo_propios=true.
    mgr_own = await client.get(
        PEDIDOS_BASE,
        params={"solo_propios": "true"},
        headers=auth_headers(manager_id, manager_email, roles=("PEDIDOS",)),
    )
    assert mgr_own.status_code == 200
    assert mgr_own.json()["total"] == 0
    assert mgr_own.json()["items"] == []

    # CLIENT always remains scoped to own orders regardless of solo_propios.
    for flag in ("true", "false"):
        client_resp = await client.get(
            PEDIDOS_BASE,
            params={"solo_propios": flag},
            headers=auth_headers(alice_id, alice_email, roles=("CLIENT",)),
        )
        assert client_resp.status_code == 200
        assert client_resp.json()["total"] == 1
        assert [item["id"] for item in client_resp.json()["items"]] == [alice_order.id]


@pytest.mark.asyncio
async def test_list_filters_by_state_and_returns_filtered_total(client):
    await seed_catalogs()
    owner_id, owner_email = await _seed_user(prefix="owner")
    product = await create_product("Milanesa", precio="100.00", stock=20)
    pending = await create_order(owner_id, items=((product.id, 1),), estado="PENDIENTE")
    confirmed = await create_order(owner_id, items=((product.id, 1),), estado="CONFIRMADO")
    await create_order(owner_id, items=((product.id, 1),), estado="EN_PREP")

    response = await client.get(
        PEDIDOS_BASE,
        params={"estado": "CONFIRMADO"},
        headers=auth_headers(owner_id, owner_email, roles=("CLIENT",)),
    )

    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 1
    assert [item["id"] for item in body["items"]] == [confirmed.id]
    assert body["items"][0]["estado_codigo"] == "CONFIRMADO"
    assert pending.id != confirmed.id


@pytest.mark.asyncio
async def test_list_filters_by_inclusive_utc_date_range(client):
    await seed_catalogs()
    owner_id, owner_email = await _seed_user(prefix="owner")
    product = await create_product("Milanesa", precio="100.00", stock=20)
    outside_before = await create_order(owner_id, items=((product.id, 1),))
    starts = await create_order(owner_id, items=((product.id, 1),))
    ends = await create_order(owner_id, items=((product.id, 1),))
    outside_after = await create_order(owner_id, items=((product.id, 1),))
    await _set_created_at(outside_before.id, datetime(2026, 12, 20, 23, 59, 59, tzinfo=UTC))
    await _set_created_at(starts.id, datetime(2026, 12, 21, 0, 0, 0, tzinfo=UTC))
    await _set_created_at(ends.id, datetime(2026, 12, 22, 23, 59, 59, tzinfo=UTC))
    await _set_created_at(outside_after.id, datetime(2026, 12, 23, 0, 0, 0, tzinfo=UTC))

    response = await client.get(
        PEDIDOS_BASE,
        params={"desde": "2026-12-21", "hasta": "2026-12-22"},
        headers=auth_headers(owner_id, owner_email, roles=("CLIENT",)),
    )

    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 2
    assert {item["id"] for item in body["items"]} == {starts.id, ends.id}


@pytest.mark.asyncio
async def test_list_rejects_start_date_after_end_date(client):
    await seed_catalogs()
    owner_id, owner_email = await _seed_user(prefix="owner")

    response = await client.get(
        PEDIDOS_BASE,
        params={"desde": "2026-12-23", "hasta": "2026-12-21"},
        headers=auth_headers(owner_id, owner_email, roles=("CLIENT",)),
    )

    assert response.status_code == 400
    body = response.json()
    assert body["status"] == 400
    assert any(error["field"] == "hasta" for error in body["errors"])
    assert "items" not in body


@pytest.mark.asyncio
async def test_list_searches_by_order_number_and_client_name_case_insensitively(client):
    await seed_catalogs()
    ana_id, _ = await _seed_user(prefix="ana", nombre="Ana", apellido="Gómez")
    beto_id, _ = await _seed_user(prefix="beto", nombre="Beto", apellido="Pérez")
    manager_id, manager_email = await _seed_user(roles=("PEDIDOS",), prefix="mgr")
    manager_headers = auth_headers(manager_id, manager_email, roles=("PEDIDOS",))
    product = await create_product("Milanesa", precio="100.00", stock=20)
    ana_order = await create_order(ana_id, items=((product.id, 1),))
    beto_order = await create_order(beto_id, items=((product.id, 1),))

    by_name = await client.get(
        PEDIDOS_BASE,
        params={"busqueda": "góm"},
        headers=manager_headers,
    )
    assert by_name.status_code == 200
    assert [item["id"] for item in by_name.json()["items"]] == [ana_order.id]
    assert by_name.json()["total"] == 1

    by_number = await client.get(
        PEDIDOS_BASE,
        params={"busqueda": str(beto_order.id)},
        headers=manager_headers,
    )
    assert by_number.status_code == 200
    assert [item["id"] for item in by_number.json()["items"]] == [beto_order.id]
    assert by_number.json()["total"] == 1


@pytest.mark.asyncio
async def test_client_search_never_widens_scope(client):
    await seed_catalogs()
    alice_id, alice_email = await _seed_user(prefix="alice", nombre="Alice", apellido="Uno")
    bob_id, _ = await _seed_user(prefix="bob", nombre="Bob", apellido="Dos")
    product = await create_product("Milanesa", precio="100.00", stock=20)
    bob_order = await create_order(bob_id, items=((product.id, 1),))
    await create_order(alice_id, items=((product.id, 1),))

    for busqueda in ("Bob", str(bob_order.id)):
        response = await client.get(
            PEDIDOS_BASE,
            params={"busqueda": busqueda},
            headers=auth_headers(alice_id, alice_email, roles=("CLIENT",)),
        )
        assert response.status_code == 200
        body = response.json()
        assert body["total"] == 0
        assert body["items"] == []


@pytest.mark.asyncio
async def test_list_paginates_and_orders_newest_first_with_id_tiebreaker(client):
    await seed_catalogs()
    owner_id, owner_email = await _seed_user(prefix="owner")
    product = await create_product("Milanesa", precio="100.00", stock=20)
    oldest = await create_order(owner_id, items=((product.id, 1),))
    middle = await create_order(owner_id, items=((product.id, 2),))
    newest = await create_order(owner_id, items=((product.id, 3),))
    tie_first = await create_order(owner_id, items=((product.id, 1),))
    tie_second = await create_order(owner_id, items=((product.id, 1),))
    await _set_created_at(oldest.id, datetime(2026, 12, 19, 10, 0, 0, tzinfo=UTC))
    await _set_created_at(middle.id, datetime(2026, 12, 20, 10, 0, 0, tzinfo=UTC))
    await _set_created_at(newest.id, datetime(2026, 12, 21, 10, 0, 0, tzinfo=UTC))
    tie_time = datetime(2026, 12, 22, 10, 0, 0, tzinfo=UTC)
    await _set_created_at(tie_first.id, tie_time)
    await _set_created_at(tie_second.id, tie_time)

    headers = auth_headers(owner_id, owner_email, roles=("CLIENT",))
    page = await client.get(
        PEDIDOS_BASE,
        params={"skip": 1, "limit": 2},
        headers=headers,
    )

    assert page.status_code == 200
    body = page.json()
    assert body["total"] == 5
    assert body["skip"] == 1
    assert body["limit"] == 2
    ordered_ids = [tie_second.id, tie_first.id, newest.id, middle.id, oldest.id]
    assert [item["id"] for item in body["items"]] == ordered_ids[1:3]

    full = await client.get(PEDIDOS_BASE, params={"limit": 10}, headers=headers)
    assert [item["id"] for item in full.json()["items"]] == ordered_ids


@pytest.mark.asyncio
async def test_repository_list_visible_returns_filtered_page_and_counts(client):
    await seed_catalogs()
    owner_id, _ = await _seed_user(prefix="owner", nombre="Repo", apellido="Tester")
    product = await create_product("Milanesa", precio="100.00", stock=20)
    first = await create_order(owner_id, items=((product.id, 2),), estado="PENDIENTE")
    second = await create_order(owner_id, items=((product.id, 1), (product.id, 3)), estado="CONFIRMADO")
    await _set_created_at(first.id, datetime(2026, 12, 20, 10, 0, 0, tzinfo=UTC))
    await _set_created_at(second.id, datetime(2026, 12, 21, 10, 0, 0, tzinfo=UTC))

    async with UnitOfWork() as uow:
        page = await uow.pedidos.list_visible(
            usuario_id=owner_id,
            estado="CONFIRMADO",
            busqueda="Repo",
            skip=0,
            limit=10,
        )

    assert page.total == 1
    assert page.skip == 0
    assert page.limit == 10
    assert len(page.items) == 1
    item = page.items[0]
    assert item["id"] == second.id
    assert item["estado_codigo"] == "CONFIRMADO"
    assert item["cantidad_items"] == 4
    assert item["cliente_nombre"] == "Repo Tester"
    assert float(item["total"]) == 450.0
    assert first.id != second.id


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "params",
    [
        {"estado": "DESCONOCIDO"},
        {"skip": -1},
        {"limit": 0},
        {"limit": 101},
        {"desde": "not-a-date"},
        {"hasta": "2026-13-40"},
    ],
)
async def test_list_rejects_invalid_query_params(client, params):
    await seed_catalogs()
    owner_id, owner_email = await _seed_user(prefix="owner")

    response = await client.get(
        PEDIDOS_BASE,
        params=params,
        headers=auth_headers(owner_id, owner_email, roles=("CLIENT",)),
    )

    assert response.status_code == 400
    body = response.json()
    assert body["status"] == 400
    assert isinstance(body["errors"], list)
    assert body["errors"]


@pytest.mark.asyncio
async def test_list_accepts_date_max_and_rejects_int64_overflow_id(client):
    await seed_catalogs()
    owner_id, owner_email = await _seed_user(prefix="edge")
    headers = auth_headers(owner_id, owner_email, roles=("CLIENT",))

    ok = await client.get(PEDIDOS_BASE, params={"hasta": "9999-12-31"}, headers=headers)
    assert ok.status_code == 200

    bad = await client.get(f"{PEDIDOS_BASE}/9223372036854775808", headers=headers)
    assert bad.status_code == 400
