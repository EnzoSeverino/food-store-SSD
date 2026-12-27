from __future__ import annotations

from decimal import Decimal

import pytest

from app.core.uow import UnitOfWork
from app.modules.productos.model import Producto, ProductoCategoria
from app.shared.models import utc_now
from tests.modules.auth.helpers import seed_user
from tests.modules.categorias.conftest import CATEGORIES_BASE, auth_headers


def problem_fields(body: dict) -> set[str]:
    return {err["field"] for err in body.get("errors", [])}


async def create_product_linked_to_category(
    db_session_factory,
    categoria_id: int,
    *,
    deleted: bool = False,
) -> int:
    async with UnitOfWork(db_session_factory) as uow:
        producto = Producto(
            nombre="Producto asociado",
            descripcion="Producto de prueba",
            imagen_url="https://example.com/producto.png",
            precio_base=Decimal("10.00"),
        )
        if deleted:
            producto.deleted_at = utc_now()
        created = await uow.productos.create(producto)
        await uow.producto_categorias.create(
            ProductoCategoria(producto_id=created.id, categoria_id=categoria_id, es_principal=True)
        )
        return created.id


@pytest.mark.asyncio
async def test_get_categorias_public_returns_nested_tree(client):
    stock_id = await seed_user(email="stock@example.com", roles=("STOCK",))

    root_resp = await client.post(
        CATEGORIES_BASE,
        headers=auth_headers(stock_id, "stock@example.com", ("STOCK",)),
        json={"nombre": "Bebidas", "padre_id": None},
    )
    assert root_resp.status_code == 201
    root = root_resp.json()

    child_resp = await client.post(
        CATEGORIES_BASE,
        headers=auth_headers(stock_id, "stock@example.com", ("STOCK",)),
        json={"nombre": "Gaseosas", "padre_id": root["id"]},
    )
    assert child_resp.status_code == 201
    child = child_resp.json()

    response = await client.get(CATEGORIES_BASE)

    assert response.status_code == 200
    assert response.json() == [
        {
            "id": root["id"],
            "nombre": "Bebidas",
            "padre_id": None,
            "subcategories": [
                {
                    "id": child["id"],
                    "nombre": "Gaseosas",
                    "padre_id": root["id"],
                    "subcategories": [],
                }
            ],
        }
    ]


@pytest.mark.asyncio
async def test_post_categoria_without_auth_returns_401(client):
    response = await client.post(CATEGORIES_BASE, json={"nombre": "Bebidas", "padre_id": None})

    assert response.status_code == 401
    assert response.headers["content-type"].startswith("application/problem+json")
    body = response.json()
    assert body["status"] == 401


@pytest.mark.asyncio
async def test_post_categoria_with_insufficient_role_returns_403(client):
    client_id = await seed_user(email="client@example.com", roles=("CLIENT",))

    response = await client.post(
        CATEGORIES_BASE,
        headers=auth_headers(client_id, "client@example.com", ("CLIENT",)),
        json={"nombre": "Bebidas", "padre_id": None},
    )

    assert response.status_code == 403
    assert response.headers["content-type"].startswith("application/problem+json")
    assert response.json()["status"] == 403


@pytest.mark.asyncio
async def test_post_categoria_duplicate_same_level_returns_400_problem(client):
    stock_id = await seed_user(email="stock@example.com", roles=("STOCK",))
    headers = auth_headers(stock_id, "stock@example.com", ("STOCK",))

    first = await client.post(CATEGORIES_BASE, headers=headers, json={"nombre": "Bebidas", "padre_id": None})
    assert first.status_code == 201

    dup = await client.post(CATEGORIES_BASE, headers=headers, json={"nombre": "bebidas", "padre_id": None})

    assert dup.status_code == 400
    assert dup.headers["content-type"].startswith("application/problem+json")
    body = dup.json()
    assert body["status"] == 400
    assert body["type"] == "urn:foodstore:error:duplicate-category"
    assert "nombre" in problem_fields(body)


@pytest.mark.asyncio
async def test_put_categoria_cycle_returns_400_problem(client):
    stock_id = await seed_user(email="stock@example.com", roles=("STOCK",))
    headers = auth_headers(stock_id, "stock@example.com", ("STOCK",))

    root = (await client.post(CATEGORIES_BASE, headers=headers, json={"nombre": "A", "padre_id": None})).json()
    child = (await client.post(CATEGORIES_BASE, headers=headers, json={"nombre": "B", "padre_id": root["id"]})).json()

    response = await client.put(
        f"{CATEGORIES_BASE}/{root['id']}",
        headers=headers,
        json={"nombre": "A", "padre_id": child["id"]},
    )

    assert response.status_code == 400
    assert response.headers["content-type"].startswith("application/problem+json")
    body = response.json()
    assert body["status"] == 400
    assert body["type"] == "urn:foodstore:error:category-cycle"
    assert "padre_id" in problem_fields(body)


@pytest.mark.asyncio
async def test_delete_categoria_blocked_by_active_child_returns_409(client):
    stock_id = await seed_user(email="stock@example.com", roles=("STOCK",))
    headers = auth_headers(stock_id, "stock@example.com", ("STOCK",))

    parent = (await client.post(CATEGORIES_BASE, headers=headers, json={"nombre": "Padre", "padre_id": None})).json()
    await client.post(CATEGORIES_BASE, headers=headers, json={"nombre": "Hijo", "padre_id": parent["id"]})

    response = await client.delete(f"{CATEGORIES_BASE}/{parent['id']}", headers=headers)

    assert response.status_code == 409
    assert response.headers["content-type"].startswith("application/problem+json")
    assert response.json()["status"] == 409
    assert response.json()["type"] == "urn:foodstore:error:category-has-children"


@pytest.mark.asyncio
async def test_delete_categoria_blocked_by_active_associated_product_returns_409(client, db_session_factory):
    stock_id = await seed_user(email="stock@example.com", roles=("STOCK",))
    headers = auth_headers(stock_id, "stock@example.com", ("STOCK",))

    cat = (await client.post(CATEGORIES_BASE, headers=headers, json={"nombre": "Con productos", "padre_id": None})).json()
    await create_product_linked_to_category(db_session_factory, cat["id"])

    response = await client.delete(f"{CATEGORIES_BASE}/{cat['id']}", headers=headers)

    assert response.status_code == 409
    assert response.headers["content-type"].startswith("application/problem+json")
    assert response.json()["status"] == 409
    assert response.json()["type"] == "urn:foodstore:error:category-has-products"

    tree = (await client.get(CATEGORIES_BASE)).json()
    assert [node["id"] for node in tree] == [cat["id"]]


@pytest.mark.asyncio
async def test_delete_categoria_allowed_when_only_soft_deleted_products_reference_it(client, db_session_factory):
    admin_id = await seed_user(email="admin@example.com", roles=("ADMIN",))
    headers = auth_headers(admin_id, "admin@example.com", ("ADMIN",))

    cat = (
        await client.post(CATEGORIES_BASE, headers=headers, json={"nombre": "Solo eliminados", "padre_id": None})
    ).json()
    await create_product_linked_to_category(db_session_factory, cat["id"], deleted=True)

    response = await client.delete(f"{CATEGORIES_BASE}/{cat['id']}", headers=headers)

    assert response.status_code == 204

    tree = (await client.get(CATEGORIES_BASE)).json()
    assert tree == []


@pytest.mark.asyncio
async def test_delete_categoria_success_returns_204_and_hides_from_tree(client):
    admin_id = await seed_user(email="admin@example.com", roles=("ADMIN",))
    headers = auth_headers(admin_id, "admin@example.com", ("ADMIN",))

    cat = (await client.post(CATEGORIES_BASE, headers=headers, json={"nombre": "Temporal", "padre_id": None})).json()

    response = await client.delete(f"{CATEGORIES_BASE}/{cat['id']}", headers=headers)
    assert response.status_code == 204

    tree = (await client.get(CATEGORIES_BASE)).json()
    assert tree == []


@pytest.mark.asyncio
async def test_put_categoria_updates_name_and_parent(client):
    stock_id = await seed_user(email="stock@example.com", roles=("STOCK",))
    headers = auth_headers(stock_id, "stock@example.com", ("STOCK",))

    root_a = (await client.post(CATEGORIES_BASE, headers=headers, json={"nombre": "Bebidas", "padre_id": None})).json()
    root_b = (await client.post(CATEGORIES_BASE, headers=headers, json={"nombre": "Comidas", "padre_id": None})).json()
    child = (
        await client.post(CATEGORIES_BASE, headers=headers, json={"nombre": "Gaseosas", "padre_id": root_a["id"]})
    ).json()

    response = await client.put(
        f"{CATEGORIES_BASE}/{child['id']}",
        headers=headers,
        json={"nombre": "Gaseosas light", "padre_id": root_b["id"]},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["id"] == child["id"]
    assert body["nombre"] == "Gaseosas light"
    assert body["padre_id"] == root_b["id"]

    tree = (await client.get(CATEGORIES_BASE)).json()
    assert tree == [
        {"id": root_a["id"], "nombre": "Bebidas", "padre_id": None, "subcategories": []},
        {
            "id": root_b["id"],
            "nombre": "Comidas",
            "padre_id": None,
            "subcategories": [
                {
                    "id": child["id"],
                    "nombre": "Gaseosas light",
                    "padre_id": root_b["id"],
                    "subcategories": [],
                }
            ],
        },
    ]


@pytest.mark.asyncio
async def test_categoria_name_with_sql_wildcards_does_not_collide(client):
    stock_id = await seed_user(email="stock@example.com", roles=("STOCK",))
    headers = auth_headers(stock_id, "stock@example.com", ("STOCK",))

    bebidas = await client.post(CATEGORIES_BASE, headers=headers, json={"nombre": "Bebidas", "padre_id": None})
    percent = await client.post(CATEGORIES_BASE, headers=headers, json={"nombre": "%", "padre_id": None})
    underscore = await client.post(CATEGORIES_BASE, headers=headers, json={"nombre": "Beb_das", "padre_id": None})

    assert bebidas.status_code == 201
    assert percent.status_code == 201
    assert underscore.status_code == 201


@pytest.mark.asyncio
async def test_categoria_id_over_int64_returns_400(client):
    stock_id = await seed_user(email="stock@example.com", roles=("STOCK",))
    headers = auth_headers(stock_id, "stock@example.com", ("STOCK",))
    too_big = 9_223_372_036_854_775_808

    resp = await client.delete(f"{CATEGORIES_BASE}/{too_big}", headers=headers)
    assert resp.status_code == 400


@pytest.mark.asyncio
async def test_concurrent_category_moves_cannot_create_cycle(client, monkeypatch):
    import asyncio

    from app.modules.categorias.repository import CategoriaRepository

    stock_id = await seed_user(email="stock@example.com", roles=("STOCK",))
    headers = auth_headers(stock_id, "stock@example.com", ("STOCK",))

    cat_a = (await client.post(CATEGORIES_BASE, headers=headers, json={"nombre": "A", "padre_id": None})).json()
    cat_b = (await client.post(CATEGORIES_BASE, headers=headers, json={"nombre": "B", "padre_id": None})).json()

    barrier = asyncio.Barrier(2)
    orig_lock = CategoriaRepository.lock_hierarchy

    async def sync_lock(self) -> None:
        await asyncio.wait_for(barrier.wait(), timeout=5.0)
        await orig_lock(self)

    with monkeypatch.context() as mp:
        mp.setattr(CategoriaRepository, "lock_hierarchy", sync_lock)
        res_a, res_b = await asyncio.gather(
            client.put(
                f"{CATEGORIES_BASE}/{cat_a['id']}",
                headers=headers,
                json={"nombre": "A", "padre_id": cat_b["id"]},
            ),
            client.put(
                f"{CATEGORIES_BASE}/{cat_b['id']}",
                headers=headers,
                json={"nombre": "B", "padre_id": cat_a["id"]},
            ),
        )

    assert sorted([res_a.status_code, res_b.status_code]) == [200, 400]
    tree = (await client.get(CATEGORIES_BASE)).json()
    assert len(tree) == 1
    assert len(tree[0]["subcategories"]) == 1
