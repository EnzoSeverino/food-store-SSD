from __future__ import annotations

import pytest

from tests.modules.auth.helpers import seed_user
from tests.modules.ingredientes.conftest import INGREDIENTS_BASE, auth_headers


def problem_fields(body: dict) -> set[str]:
    return {err["field"] for err in body.get("errors", [])}


@pytest.mark.asyncio
async def test_get_ingredientes_requires_auth_and_stock_or_admin_role(client):
    no_auth = await client.get(INGREDIENTS_BASE)
    assert no_auth.status_code == 401
    assert no_auth.headers["content-type"].startswith("application/problem+json")

    client_id = await seed_user(email="client@example.com", roles=("CLIENT",))
    forbidden = await client.get(INGREDIENTS_BASE, headers=auth_headers(client_id, "client@example.com", ("CLIENT",)))
    assert forbidden.status_code == 403
    assert forbidden.headers["content-type"].startswith("application/problem+json")


@pytest.mark.asyncio
async def test_list_ingredientes_paginates_and_filters_by_allergen(client):
    stock_id = await seed_user(email="stock@example.com", roles=("STOCK",))
    headers = auth_headers(stock_id, "stock@example.com", ("STOCK",))

    r1 = await client.post(INGREDIENTS_BASE, headers=headers, json={"nombre": "Leche", "es_alergeno": True})
    r2 = await client.post(INGREDIENTS_BASE, headers=headers, json={"nombre": "Harina", "es_alergeno": False})
    r3 = await client.post(INGREDIENTS_BASE, headers=headers, json={"nombre": "Huevo", "es_alergeno": True})
    assert r1.status_code == 201
    assert r2.status_code == 201
    assert r3.status_code == 201

    page = await client.get(INGREDIENTS_BASE, headers=headers, params={"skip": 0, "limit": 2})
    assert page.status_code == 200
    body = page.json()
    assert body["total"] == 3
    assert body["skip"] == 0
    assert body["limit"] == 2
    assert len(body["items"]) == 2
    assert {item["nombre"] for item in body["items"]}.issubset({"Leche", "Harina", "Huevo"})

    allergens = await client.get(INGREDIENTS_BASE, headers=headers, params={"es_alergeno": True})
    assert allergens.status_code == 200
    abody = allergens.json()
    assert abody["total"] == 2
    assert all(item["es_alergeno"] is True for item in abody["items"])
    assert {item["nombre"] for item in abody["items"]} == {"Leche", "Huevo"}


@pytest.mark.asyncio
async def test_create_ingredient_rejects_duplicate_name_case_insensitive(client):
    stock_id = await seed_user(email="stock@example.com", roles=("STOCK",))
    headers = auth_headers(stock_id, "stock@example.com", ("STOCK",))

    first = await client.post(INGREDIENTS_BASE, headers=headers, json={"nombre": "Leche", "es_alergeno": True})
    assert first.status_code == 201

    dup = await client.post(INGREDIENTS_BASE, headers=headers, json={"nombre": " leche ", "es_alergeno": False})
    assert dup.status_code == 409
    assert dup.headers["content-type"].startswith("application/problem+json")
    assert dup.json()["status"] == 409
    assert dup.json()["type"] == "urn:foodstore:error:duplicate-ingredient"


@pytest.mark.asyncio
async def test_create_ingredient_rejects_invalid_payload(client):
    stock_id = await seed_user(email="stock@example.com", roles=("STOCK",))
    headers = auth_headers(stock_id, "stock@example.com", ("STOCK",))

    missing_name = await client.post(INGREDIENTS_BASE, headers=headers, json={"es_alergeno": True})
    assert missing_name.status_code == 400
    body = missing_name.json()
    assert body["status"] == 400
    assert any("nombre" in f for f in problem_fields(body))

    missing_flag = await client.post(INGREDIENTS_BASE, headers=headers, json={"nombre": "Leche"})
    assert missing_flag.status_code == 400
    body2 = missing_flag.json()
    assert body2["status"] == 400
    assert any("es_alergeno" in f for f in problem_fields(body2))


@pytest.mark.asyncio
async def test_update_ingredient_success_and_conflict_and_not_found(client):
    stock_id = await seed_user(email="stock@example.com", roles=("STOCK",))
    headers = auth_headers(stock_id, "stock@example.com", ("STOCK",))

    await client.post(INGREDIENTS_BASE, headers=headers, json={"nombre": "Leche", "es_alergeno": True})
    huevo = (await client.post(INGREDIENTS_BASE, headers=headers, json={"nombre": "Huevo", "es_alergeno": True})).json()

    updated = await client.put(
        f"{INGREDIENTS_BASE}/{huevo['id']}",
        headers=headers,
        json={"nombre": "Huevo de gallina", "es_alergeno": False},
    )
    assert updated.status_code == 200
    assert updated.json() == {"id": huevo["id"], "nombre": "Huevo de gallina", "es_alergeno": False}

    conflict = await client.put(
        f"{INGREDIENTS_BASE}/{huevo['id']}",
        headers=headers,
        json={"nombre": "LECHE", "es_alergeno": False},
    )
    assert conflict.status_code == 409
    assert conflict.json()["status"] == 409

    missing = await client.put(
        f"{INGREDIENTS_BASE}/999999",
        headers=headers,
        json={"nombre": "X", "es_alergeno": False},
    )
    assert missing.status_code == 404
    assert missing.headers["content-type"].startswith("application/problem+json")


@pytest.mark.asyncio
async def test_delete_ingredient_soft_deletes_and_hides_from_list(client):
    admin_id = await seed_user(email="admin@example.com", roles=("ADMIN",))
    headers = auth_headers(admin_id, "admin@example.com", ("ADMIN",))

    created = (
        await client.post(INGREDIENTS_BASE, headers=headers, json={"nombre": "Leche", "es_alergeno": True})
    ).json()

    deleted = await client.delete(f"{INGREDIENTS_BASE}/{created['id']}", headers=headers)
    assert deleted.status_code == 204

    listed = await client.get(INGREDIENTS_BASE, headers=headers)
    assert listed.status_code == 200
    assert listed.json()["items"] == []
    assert listed.json()["total"] == 0

    missing_delete = await client.delete(f"{INGREDIENTS_BASE}/{created['id']}", headers=headers)
    assert missing_delete.status_code == 404


@pytest.mark.asyncio
async def test_ingrediente_name_with_sql_wildcards_does_not_collide(client):
    stock_id = await seed_user(email="stock@example.com", roles=("STOCK",))
    headers = auth_headers(stock_id, "stock@example.com", ("STOCK",))

    assert (await client.post(INGREDIENTS_BASE, headers=headers, json={"nombre": "Harina", "es_alergeno": True})).status_code == 201
    assert (await client.post(INGREDIENTS_BASE, headers=headers, json={"nombre": "%", "es_alergeno": False})).status_code == 201
    assert (await client.post(INGREDIENTS_BASE, headers=headers, json={"nombre": "Har_na", "es_alergeno": False})).status_code == 201


@pytest.mark.asyncio
async def test_ingrediente_id_over_int64_returns_400(client):
    stock_id = await seed_user(email="stock@example.com", roles=("STOCK",))
    headers = auth_headers(stock_id, "stock@example.com", ("STOCK",))
    resp = await client.delete(f"{INGREDIENTS_BASE}/9223372036854775808", headers=headers)
    assert resp.status_code == 400


@pytest.mark.asyncio
async def test_delete_ingredient_blocked_when_used_by_active_product_and_updates_reflect(client):
    stock_id = await seed_user(email="stock@example.com", roles=("STOCK",))
    headers = auth_headers(stock_id, "stock@example.com", ("STOCK",))

    ing = (
        await client.post(INGREDIENTS_BASE, headers=headers, json={"nombre": "Leche", "es_alergeno": False})
    ).json()
    product = (
        await client.post(
            "/api/v1/productos",
            headers=headers,
            json={
                "nombre": "Licuado",
                "descripcion": "Cremoso",
                "imagen_url": "https://example.com/licuado.png",
                "precio_base": "120.00",
                "stock_cantidad": 10,
                "disponible": True,
                "ingredientes": [{"ingrediente_id": ing["id"], "es_removible": True}],
            },
        )
    ).json()

    blocked = await client.delete(f"{INGREDIENTS_BASE}/{ing['id']}", headers=headers)
    assert blocked.status_code == 409
    assert blocked.headers["content-type"].startswith("application/problem+json")
    assert blocked.json()["type"] == "urn:foodstore:error:ingredient-in-use"

    updated = await client.put(
        f"{INGREDIENTS_BASE}/{ing['id']}",
        headers=headers,
        json={"nombre": "Leche entera", "es_alergeno": True},
    )
    assert updated.status_code == 200

    public_detail = await client.get(f"/api/v1/productos/{product['id']}")
    assert public_detail.status_code == 200
    assert public_detail.json()["ingredientes"] == [
        {"id": ing["id"], "nombre": "Leche entera", "es_alergeno": True, "es_removible": True}
    ]

    mgmt_detail = await client.get(f"/api/v1/gestion/productos/{product['id']}", headers=headers)
    assert mgmt_detail.status_code == 200
    assert mgmt_detail.json()["ingredientes"] == [
        {"id": ing["id"], "nombre": "Leche entera", "es_alergeno": True, "es_removible": True}
    ]

    # Once the product is soft-deleted, the ingredient can be deleted.
    assert (await client.delete(f"/api/v1/productos/{product['id']}", headers=headers)).status_code == 204
    deleted = await client.delete(f"{INGREDIENTS_BASE}/{ing['id']}", headers=headers)
    assert deleted.status_code == 204

