from __future__ import annotations

import asyncio

import pytest

from app.core.uow import UnitOfWork
from tests.modules.auth.helpers import seed_user
from tests.modules.productos.conftest import (
    CATEGORIES_BASE,
    INGREDIENTS_BASE,
    PRODUCTS_BASE,
    auth_headers,
)


def problem_fields(body: dict) -> set[str]:
    return {err["field"] for err in body.get("errors", [])}


def product_payload(**overrides) -> dict:
    payload = {
        "nombre": "Agua Mineral",
        "descripcion": "Botella sin gas",
        "imagen_url": "https://example.com/agua.png",
        "precio_base": "10.50",
    }
    payload.update(overrides)
    return payload


async def seed_manager(email: str = "stock@example.com", roles: tuple[str, ...] = ("STOCK",)):
    user_id = await seed_user(email=email, roles=roles)
    return user_id, auth_headers(user_id, email, roles)


async def create_categoria(client, headers, nombre: str, padre_id: int | None = None) -> dict:
    response = await client.post(
        CATEGORIES_BASE,
        headers=headers,
        json={"nombre": nombre, "padre_id": padre_id},
    )
    assert response.status_code == 201, response.text
    return response.json()


async def create_ingrediente(client, headers, nombre: str, *, es_alergeno: bool = False) -> dict:
    response = await client.post(
        INGREDIENTS_BASE,
        headers=headers,
        json={"nombre": nombre, "es_alergeno": es_alergeno},
    )
    assert response.status_code == 201, response.text
    return response.json()


async def create_producto(client, headers, **overrides) -> dict:
    response = await client.post(PRODUCTS_BASE, headers=headers, json=product_payload(**overrides))
    assert response.status_code == 201, response.text
    return response.json()


@pytest.mark.asyncio
async def test_public_listing_returns_only_available_active_products_and_omits_stock(client):
    _, headers = await seed_manager()
    cat = await create_categoria(client, headers, "Bebidas")

    visible = await create_producto(
        client, headers, nombre="Agua Mineral", precio_base="10.50", stock_cantidad=4, categorias=[{"categoria_id": cat["id"], "es_principal": True}]
    )
    await create_producto(client, headers, nombre="Oculto", disponible=False)
    deleted = await create_producto(client, headers, nombre="Eliminado")
    assert (await client.delete(f"{PRODUCTS_BASE}/{deleted['id']}", headers=headers)).status_code == 204

    response = await client.get(PRODUCTS_BASE)
    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 1
    assert body["skip"] == 0
    assert body["limit"] == 20
    assert [item["nombre"] for item in body["items"]] == ["Agua Mineral"]
    item = body["items"][0]
    assert item["id"] == visible["id"]
    assert item["precio_base"] == 10.5
    assert item["hay_stock"] is True
    assert "stock_cantidad" not in item


@pytest.mark.asyncio
async def test_public_listing_empty_catalog(client):
    response = await client.get(PRODUCTS_BASE)

    assert response.status_code == 200
    assert response.json() == {"items": [], "total": 0, "skip": 0, "limit": 20}


@pytest.mark.asyncio
async def test_public_allergen_options_return_only_active_allergens_for_clients_and_guests(client):
    _, manager_headers = await seed_manager()
    almendra = await create_ingrediente(client, manager_headers, "Almendra", es_alergeno=True)
    mani = await create_ingrediente(client, manager_headers, "Maní", es_alergeno=True)
    sal = await create_ingrediente(client, manager_headers, "Sal", es_alergeno=False)
    deleted = await create_ingrediente(client, manager_headers, "Leche", es_alergeno=True)
    assert (
        await client.delete(f"{INGREDIENTS_BASE}/{deleted['id']}", headers=manager_headers)
    ).status_code == 204

    client_id = await seed_user(email="catalog-client@example.com", roles=("CLIENT",))
    client_headers = auth_headers(client_id, "catalog-client@example.com", ("CLIENT",))

    for headers in ({}, client_headers, manager_headers):
        response = await client.get(f"{PRODUCTS_BASE}/alergenos", headers=headers)
        assert response.status_code == 200
        body = response.json()
        assert body == [
            {"id": almendra["id"], "nombre": "Almendra"},
            {"id": mani["id"], "nombre": "Maní"},
        ]
        assert all(set(item) == {"id", "nombre"} for item in body)

    assert sal["id"] not in {item["id"] for item in body}
    assert deleted["id"] not in {item["id"] for item in body}


@pytest.mark.asyncio
async def test_public_allergen_options_empty_catalog(client):
    response = await client.get(f"{PRODUCTS_BASE}/alergenos")

    assert response.status_code == 200
    assert response.json() == []


@pytest.mark.asyncio
async def test_category_filter_includes_descendants_and_rejects_unknown_or_deleted(client):
    _, headers = await seed_manager()
    bebidas = await create_categoria(client, headers, "Bebidas")
    gaseosas = await create_categoria(client, headers, "Gaseosas", padre_id=bebidas["id"])
    comidas = await create_categoria(client, headers, "Comidas")

    await create_producto(
        client, headers, nombre="Agua", categorias=[{"categoria_id": gaseosas["id"], "es_principal": True}]
    )
    await create_producto(
        client, headers, nombre="Pan", categorias=[{"categoria_id": comidas["id"], "es_principal": True}]
    )

    by_parent = await client.get(PRODUCTS_BASE, params={"categoria": bebidas["id"]})
    assert by_parent.status_code == 200
    assert by_parent.json()["total"] == 1
    assert [item["nombre"] for item in by_parent.json()["items"]] == ["Agua"]

    by_other = await client.get(PRODUCTS_BASE, params={"categoria": comidas["id"]})
    assert [item["nombre"] for item in by_other.json()["items"]] == ["Pan"]

    missing = await client.get(PRODUCTS_BASE, params={"categoria": 999999})
    assert missing.status_code == 404
    assert missing.headers["content-type"].startswith("application/problem+json")

    temp = await create_categoria(client, headers, "Temporal")
    assert (await client.delete(f"{CATEGORIES_BASE}/{temp['id']}", headers=headers)).status_code == 204
    deleted = await client.get(PRODUCTS_BASE, params={"categoria": temp["id"]})
    assert deleted.status_code == 404


@pytest.mark.asyncio
async def test_search_is_case_insensitive_literal_and_combines_with_visibility(client):
    _, headers = await seed_manager()
    await create_producto(client, headers, nombre="Agua Mineral")
    await create_producto(client, headers, nombre="100% Jugo")
    await create_producto(client, headers, nombre="JugoXVerde")
    await create_producto(client, headers, nombre="Agua Oculta", disponible=False)
    deleted = await create_producto(client, headers, nombre="Agua Eliminada")
    assert (await client.delete(f"{PRODUCTS_BASE}/{deleted['id']}", headers=headers)).status_code == 204

    search = await client.get(PRODUCTS_BASE, params={"busqueda": "agua"})
    assert search.status_code == 200
    assert [item["nombre"] for item in search.json()["items"]] == ["Agua Mineral"]

    percent = await client.get(PRODUCTS_BASE, params={"busqueda": "%"})
    assert [item["nombre"] for item in percent.json()["items"]] == ["100% Jugo"]


@pytest.mark.asyncio
async def test_price_range_filter_inclusive_and_rejects_inverted_or_invalid_bounds(client):
    _, headers = await seed_manager()
    await create_producto(client, headers, nombre="Barato", precio_base="20.00")
    await create_producto(client, headers, nombre="Medio", precio_base="50.00")
    await create_producto(client, headers, nombre="Caro", precio_base="100.00")

    response = await client.get(PRODUCTS_BASE, params={"precio_min": "20.00", "precio_max": "50.00"})
    assert response.status_code == 200
    assert [item["nombre"] for item in response.json()["items"]] == ["Barato", "Medio"]
    assert response.json()["total"] == 2

    inverted = await client.get(PRODUCTS_BASE, params={"precio_min": "60.00", "precio_max": "10.00"})
    assert inverted.status_code == 400
    assert inverted.headers["content-type"].startswith("application/problem+json")
    assert {"precio_min", "precio_max"} & problem_fields(inverted.json())

    invalid = await client.get(PRODUCTS_BASE, params={"precio_min": "10.123"})
    assert invalid.status_code == 400
    negative = await client.get(PRODUCTS_BASE, params={"precio_min": "-1"})
    assert negative.status_code == 400


@pytest.mark.asyncio
async def test_allergen_exclusion_filter_and_malformed_filter(client):
    _, headers = await seed_manager()
    mani = await create_ingrediente(client, headers, "Mani", es_alergeno=True)
    leche = await create_ingrediente(client, headers, "Leche", es_alergeno=True)
    sal = await create_ingrediente(client, headers, "Sal", es_alergeno=False)
    await create_producto(
        client, headers, nombre="Con Mani", ingredientes=[{"ingrediente_id": mani["id"], "es_removible": False}]
    )
    await create_producto(
        client, headers, nombre="Con Leche", ingredientes=[{"ingrediente_id": leche["id"], "es_removible": True}]
    )
    await create_producto(
        client, headers, nombre="Con Sal", ingredientes=[{"ingrediente_id": sal["id"], "es_removible": False}]
    )

    response = await client.get(PRODUCTS_BASE, params={"excluir_alergenos": f"{mani['id']},{leche['id']}"})
    assert response.status_code == 200
    assert [item["nombre"] for item in response.json()["items"]] == ["Con Sal"]
    assert response.json()["total"] == 1

    for bad in ("abc", "0", "-1", "1,,2"):
        malformed = await client.get(PRODUCTS_BASE, params={"excluir_alergenos": bad})
        assert malformed.status_code == 400
        assert malformed.headers["content-type"].startswith("application/problem+json")


@pytest.mark.asyncio
async def test_public_detail_returns_categories_ingredients_and_hay_stock_without_quantity(client):
    _, headers = await seed_manager()
    cat = await create_categoria(client, headers, "Bebidas")
    ing = await create_ingrediente(client, headers, "Leche", es_alergeno=True)
    created = await create_producto(
        client,
        headers,
        nombre="Cafe",
        precio_base="250.50",
        stock_cantidad=0,
        categorias=[{"categoria_id": cat["id"], "es_principal": True}],
        ingredientes=[{"ingrediente_id": ing["id"], "es_removible": False}],
    )

    response = await client.get(f"{PRODUCTS_BASE}/{created['id']}")
    assert response.status_code == 200
    body = response.json()
    assert body["nombre"] == "Cafe"
    assert body["precio_base"] == 250.5
    assert body["hay_stock"] is False
    assert "stock_cantidad" not in body
    assert body["categorias"] == [{"id": cat["id"], "nombre": "Bebidas", "es_principal": True}]
    assert body["ingredientes"] == [
        {"id": ing["id"], "nombre": "Leche", "es_alergeno": True, "es_removible": False}
    ]

    stock_zero_detail = await client.get(f"{PRODUCTS_BASE}/{created['id']}")
    assert stock_zero_detail.json()["hay_stock"] is False

    updated = await client.patch(
        f"{PRODUCTS_BASE}/{created['id']}/stock", headers=headers, json={"cantidad": 3}
    )
    assert updated.status_code == 200
    with_stock = await client.get(f"{PRODUCTS_BASE}/{created['id']}")
    assert with_stock.json()["hay_stock"] is True
    assert "stock_cantidad" not in with_stock.json()


@pytest.mark.asyncio
async def test_public_detail_hides_unavailable_deleted_and_missing_products(client):
    _, headers = await seed_manager()
    hidden = await create_producto(client, headers, nombre="Oculto", disponible=False)
    deleted = await create_producto(client, headers, nombre="Eliminado")
    assert (await client.delete(f"{PRODUCTS_BASE}/{deleted['id']}", headers=headers)).status_code == 204

    for product_id in (hidden["id"], deleted["id"], 999999):
        response = await client.get(f"{PRODUCTS_BASE}/{product_id}")
        assert response.status_code == 404
        assert response.headers["content-type"].startswith("application/problem+json")


@pytest.mark.asyncio
async def test_management_visibility_includes_unavailable_and_deleted_with_stock(client):
    stock_id, headers = await seed_manager()
    hidden = await create_producto(client, headers, nombre="Oculto", disponible=False, stock_cantidad=6)
    deleted = await create_producto(client, headers, nombre="Eliminado", stock_cantidad=2)
    assert (await client.delete(f"{PRODUCTS_BASE}/{deleted['id']}", headers=headers)).status_code == 204

    response = await client.get(
        PRODUCTS_BASE,
        headers=headers,
        params={"incluir_eliminados": "true"},
    )
    assert response.status_code == 200
    body = response.json()
    assert {item["nombre"] for item in body["items"]} == {"Oculto", "Eliminado"}
    assert body["total"] == 2
    by_name = {item["nombre"]: item for item in body["items"]}
    assert by_name["Oculto"]["stock_cantidad"] == 6
    assert by_name["Eliminado"]["stock_cantidad"] == 2
    assert by_name["Eliminado"]["deleted_at"] is not None

    unavailable_only = await client.get(PRODUCTS_BASE, headers=headers, params={"disponible": "false"})
    assert [item["nombre"] for item in unavailable_only.json()["items"]] == ["Oculto"]

    detail = await client.get(
        f"{PRODUCTS_BASE}/{deleted['id']}", headers=headers, params={"incluir_eliminados": "true"}
    )
    assert detail.status_code == 200
    assert detail.json()["stock_cantidad"] == 2
    assert detail.json()["deleted_at"] is not None

    hidden_detail = await client.get(f"{PRODUCTS_BASE}/{hidden['id']}", headers=headers)
    assert hidden_detail.status_code == 200
    assert hidden_detail.json()["stock_cantidad"] == 6

    hidden_without_flag = await client.get(f"{PRODUCTS_BASE}/{deleted['id']}", headers=headers)
    assert hidden_without_flag.status_code == 404


@pytest.mark.asyncio
async def test_management_responses_include_hay_stock_for_catalog_and_detail(client):
    _, headers = await seed_manager()
    with_stock = await create_producto(
        client, headers, nombre="Con stock", stock_cantidad=5, disponible=True
    )
    without_stock = await create_producto(
        client, headers, nombre="Sin stock", stock_cantidad=0, disponible=True
    )

    listing = await client.get(PRODUCTS_BASE, headers=headers)
    assert listing.status_code == 200
    by_name = {item["nombre"]: item for item in listing.json()["items"]}
    assert by_name["Con stock"]["hay_stock"] is True
    assert by_name["Con stock"]["stock_cantidad"] == 5
    assert by_name["Sin stock"]["hay_stock"] is False
    assert by_name["Sin stock"]["stock_cantidad"] == 0

    detail = await client.get(f"{PRODUCTS_BASE}/{with_stock['id']}", headers=headers)
    assert detail.status_code == 200
    assert detail.json()["hay_stock"] is True

    empty_detail = await client.get(f"{PRODUCTS_BASE}/{without_stock['id']}", headers=headers)
    assert empty_detail.status_code == 200
    assert empty_detail.json()["hay_stock"] is False
    assert empty_detail.json()["disponible"] is True

    created = await create_producto(
        client, headers, nombre="Recien creado", stock_cantidad=3
    )
    assert created["hay_stock"] is True


@pytest.mark.asyncio
async def test_non_management_cannot_broaden_visibility(client):
    _, stock_headers = await seed_manager()
    client_id = await seed_user(email="client@example.com", roles=("CLIENT",))
    client_headers = auth_headers(client_id, "client@example.com", ("CLIENT",))
    hidden = await create_producto(client, stock_headers, nombre="Oculto", disponible=False, stock_cantidad=4)
    deleted = await create_producto(client, stock_headers, nombre="Eliminado", stock_cantidad=2)
    assert (
        await client.delete(f"{PRODUCTS_BASE}/{deleted['id']}", headers=stock_headers)
    ).status_code == 204

    for headers in ({}, client_headers):
        listing = await client.get(
            PRODUCTS_BASE,
            headers=headers,
            params={"disponible": "false", "incluir_eliminados": "true"},
        )
        assert listing.status_code == 200
        assert listing.json()["items"] == []
        assert listing.json()["total"] == 0

        detail = await client.get(
            f"{PRODUCTS_BASE}/{hidden['id']}", headers=headers, params={"incluir_eliminados": "true"}
        )
        assert detail.status_code == 404

        deleted_detail = await client.get(
            f"{PRODUCTS_BASE}/{deleted['id']}", headers=headers, params={"incluir_eliminados": "true"}
        )
        assert deleted_detail.status_code == 404


@pytest.mark.asyncio
async def test_invalid_expired_or_deactivated_token_on_public_reads_returns_401(client):
    from app.core.security import create_access_token

    manager_id, headers = await seed_manager()
    product = await create_producto(client, headers, nombre="Agua", stock_cantidad=3)

    expired_token = create_access_token(
        subject=str(manager_id),
        email="stock@example.com",
        roles=["STOCK"],
        expires_minutes=-5,
    )
    bad_headers_list = [
        {"Authorization": "Bearer not-a-valid-token"},
        {"Authorization": f"Bearer {expired_token}"},
    ]
    for bad_headers in bad_headers_list:
        listing = await client.get(PRODUCTS_BASE, headers=bad_headers)
        assert listing.status_code == 401
        assert listing.headers.get("www-authenticate") == "Bearer"

        detail = await client.get(f"{PRODUCTS_BASE}/{product['id']}", headers=bad_headers)
        assert detail.status_code == 401
        assert detail.headers.get("www-authenticate") == "Bearer"

    # Without Authorization header, public access remains allowed.
    anon_listing = await client.get(PRODUCTS_BASE)
    assert anon_listing.status_code == 200
    assert "stock_cantidad" not in anon_listing.json()["items"][0]

    # Deactivated user sending valid token also receives 401.
    async with UnitOfWork() as uow:
        user = await uow.usuarios.get_by_id(manager_id)
        await uow.usuarios.update(user, {"activo": False})
    deactivated = await client.get(PRODUCTS_BASE, headers=headers)
    assert deactivated.status_code == 401
    assert deactivated.headers.get("www-authenticate") == "Bearer"


@pytest.mark.asyncio
async def test_gestion_productos_endpoints_enforce_rbac_and_expose_stock(client):
    _, manager_headers = await seed_manager(email="stock-g@example.com", roles=("STOCK",))
    _, admin_headers = await seed_manager(email="admin-g@example.com", roles=("ADMIN",))
    _, client_headers = await seed_manager(email="client-g@example.com", roles=("CLIENT",))
    _, pedidos_headers = await seed_manager(email="pedidos-g@example.com", roles=("PEDIDOS",))

    visible = await create_producto(client, manager_headers, nombre="Milanesa", stock_cantidad=7)
    hidden = await create_producto(client, manager_headers, nombre="Oculta", disponible=False, stock_cantidad=2)
    deleted = await create_producto(client, manager_headers, nombre="Borrada", stock_cantidad=5)
    assert (await client.delete(f"{PRODUCTS_BASE}/{deleted['id']}", headers=manager_headers)).status_code == 204

    gestion_base = "/api/v1/gestion/productos"
    assert (await client.get(gestion_base)).status_code == 401
    assert (await client.get(f"{gestion_base}/{visible['id']}")).status_code == 401

    for denied_headers in (client_headers, pedidos_headers):
        assert (await client.get(gestion_base, headers=denied_headers)).status_code == 403
        assert (await client.get(f"{gestion_base}/{visible['id']}", headers=denied_headers)).status_code == 403

    for ok_headers in (manager_headers, admin_headers):
        listing = await client.get(gestion_base, headers=ok_headers, params={"incluir_eliminados": "true"})
        assert listing.status_code == 200
        items_by_id = {item["id"]: item for item in listing.json()["items"]}
        assert set(items_by_id) == {visible["id"], hidden["id"], deleted["id"]}
        assert items_by_id[visible["id"]]["stock_cantidad"] == 7
        assert items_by_id[hidden["id"]]["stock_cantidad"] == 2
        assert items_by_id[deleted["id"]]["stock_cantidad"] == 5

        detail = await client.get(
            f"{gestion_base}/{deleted['id']}",
            headers=ok_headers,
            params={"incluir_eliminados": "true"},
        )
        assert detail.status_code == 200
        assert detail.json()["stock_cantidad"] == 5
        assert detail.json()["deleted_at"] is not None


@pytest.mark.asyncio
async def test_create_product_returns_201_and_persists(client):
    _, headers = await seed_manager()
    cat = await create_categoria(client, headers, "Bebidas")
    ing = await create_ingrediente(client, headers, "Leche", es_alergeno=True)

    response = await client.post(
        PRODUCTS_BASE,
        headers=headers,
        json=product_payload(
            nombre="  Cafe  ",
            precio_base="250.50",
            stock_cantidad=7,
            disponible=True,
            categorias=[{"categoria_id": cat["id"], "es_principal": True}],
            ingredientes=[{"ingrediente_id": ing["id"], "es_removible": True}],
        ),
    )
    assert response.status_code == 201
    body = response.json()
    assert body["nombre"] == "Cafe"
    assert body["precio_base"] == 250.5
    assert body["stock_cantidad"] == 7
    assert body["deleted_at"] is None
    assert body["categorias"] == [{"id": cat["id"], "nombre": "Bebidas", "es_principal": True}]
    assert body["ingredientes"] == [
        {"id": ing["id"], "nombre": "Leche", "es_alergeno": True, "es_removible": True}
    ]

    public = await client.get(f"{PRODUCTS_BASE}/{body['id']}")
    assert public.status_code == 200
    assert public.json()["hay_stock"] is True


@pytest.mark.asyncio
async def test_create_product_rejects_invalid_fields_and_unknown_field(client):
    _, headers = await seed_manager()

    invalid_payloads = [
        product_payload(precio_base="0"),
        product_payload(precio_base="-1"),
        product_payload(precio_base="10.123"),
        product_payload(stock_cantidad=-1),
        product_payload(nombre="   "),
        product_payload(extra_field="x"),
    ]
    for payload in invalid_payloads:
        response = await client.post(PRODUCTS_BASE, headers=headers, json=payload)
        assert response.status_code == 400, payload
        assert response.headers["content-type"].startswith("application/problem+json")
        assert response.json()["status"] == 400

    listing = await client.get(PRODUCTS_BASE, headers=headers)
    assert listing.json()["total"] == 0


@pytest.mark.asyncio
async def test_update_product_changes_fields_keeps_stock_and_replaces_associations(client):
    _, headers = await seed_manager()
    cat_a = await create_categoria(client, headers, "Bebidas")
    cat_b = await create_categoria(client, headers, "Comidas")
    ing = await create_ingrediente(client, headers, "Sal")
    created = await create_producto(
        client,
        headers,
        nombre="Agua",
        stock_cantidad=9,
        categorias=[{"categoria_id": cat_a["id"], "es_principal": True}],
    )

    response = await client.put(
        f"{PRODUCTS_BASE}/{created['id']}",
        headers=headers,
        json={
            "nombre": "Agua Premium",
            "descripcion": "Nueva descripcion",
            "imagen_url": "https://example.com/premium.png",
            "precio_base": "12.75",
            "disponible": False,
            "categorias": [{"categoria_id": cat_b["id"], "es_principal": True}],
            "ingredientes": [{"ingrediente_id": ing["id"], "es_removible": False}],
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert body["nombre"] == "Agua Premium"
    assert body["precio_base"] == 12.75
    assert body["disponible"] is False
    assert body["stock_cantidad"] == 9
    assert [item["id"] for item in body["categorias"]] == [cat_b["id"]]
    assert [item["id"] for item in body["ingredientes"]] == [ing["id"]]

    without_associations = await client.put(
        f"{PRODUCTS_BASE}/{created['id']}",
        headers=headers,
        json={
            "nombre": "Agua Premium 2",
            "descripcion": "Otra",
            "imagen_url": "https://example.com/premium2.png",
            "precio_base": "13.00",
        },
    )
    assert without_associations.status_code == 200
    assert without_associations.json()["stock_cantidad"] == 9
    assert without_associations.json()["disponible"] is False
    assert [item["id"] for item in without_associations.json()["categorias"]] == [cat_b["id"]]

    with_stock_field = await client.put(
        f"{PRODUCTS_BASE}/{created['id']}",
        headers=headers,
        json={**product_payload(), "stock_cantidad": 1},
    )
    assert with_stock_field.status_code == 400


@pytest.mark.asyncio
async def test_update_product_missing_or_deleted_returns_404(client):
    _, headers = await seed_manager()
    created = await create_producto(client, headers, nombre="Agua")
    assert (await client.delete(f"{PRODUCTS_BASE}/{created['id']}", headers=headers)).status_code == 204

    for product_id in (created["id"], 999999):
        response = await client.put(
            f"{PRODUCTS_BASE}/{product_id}", headers=headers, json=product_payload()
        )
        assert response.status_code == 404
        assert response.headers["content-type"].startswith("application/problem+json")

    deleted_detail = await client.get(
        f"{PRODUCTS_BASE}/{created['id']}", headers=headers, params={"incluir_eliminados": "true"}
    )
    assert deleted_detail.json()["nombre"] == "Agua"


@pytest.mark.asyncio
async def test_delete_product_soft_deletes_and_hides_from_public(client):
    _, headers = await seed_manager()
    cat = await create_categoria(client, headers, "Bebidas")
    created = await create_producto(
        client,
        headers,
        nombre="Temporal",
        categorias=[{"categoria_id": cat["id"], "es_principal": True}],
    )

    response = await client.delete(f"{PRODUCTS_BASE}/{created['id']}", headers=headers)
    assert response.status_code == 204

    assert (await client.get(PRODUCTS_BASE)).json()["total"] == 0
    assert (await client.get(PRODUCTS_BASE, params={"categoria": cat["id"]})).json()["total"] == 0
    assert (await client.get(f"{PRODUCTS_BASE}/{created['id']}")).status_code == 404

    management = await client.get(
        PRODUCTS_BASE, headers=headers, params={"incluir_eliminados": "true"}
    )
    assert management.json()["total"] == 1
    assert management.json()["items"][0]["deleted_at"] is not None

    second = await client.delete(f"{PRODUCTS_BASE}/{created['id']}", headers=headers)
    assert second.status_code == 404
    missing = await client.delete(f"{PRODUCTS_BASE}/999999", headers=headers)
    assert missing.status_code == 404


@pytest.mark.asyncio
async def test_replace_categories_rules(client):
    _, headers = await seed_manager()
    cat_a = await create_categoria(client, headers, "Bebidas")
    cat_b = await create_categoria(client, headers, "Comidas")
    cat_c = await create_categoria(client, headers, "Postres")
    product = await create_producto(client, headers, nombre="Producto")

    replaced = await client.put(
        f"{PRODUCTS_BASE}/{product['id']}/categorias",
        headers=headers,
        json={
            "categorias": [
                {"categoria_id": cat_a["id"], "es_principal": False},
                {"categoria_id": cat_b["id"], "es_principal": False},
            ]
        },
    )
    assert replaced.status_code == 200
    categories = replaced.json()["categorias"]
    assert len(categories) == 2
    principal = [item for item in categories if item["es_principal"]]
    assert len(principal) == 1
    assert principal[0]["id"] == cat_a["id"]

    in_a = await client.get(PRODUCTS_BASE, params={"categoria": cat_a["id"]})
    assert in_a.json()["total"] == 1

    removed = await client.put(
        f"{PRODUCTS_BASE}/{product['id']}/categorias",
        headers=headers,
        json={"categorias": [{"categoria_id": cat_b["id"], "es_principal": True}]},
    )
    assert removed.status_code == 200
    assert [item["id"] for item in removed.json()["categorias"]] == [cat_b["id"]]
    in_a_after = await client.get(PRODUCTS_BASE, params={"categoria": cat_a["id"]})
    assert in_a_after.json()["total"] == 0

    multiple_principal = await client.put(
        f"{PRODUCTS_BASE}/{product['id']}/categorias",
        headers=headers,
        json={
            "categorias": [
                {"categoria_id": cat_a["id"], "es_principal": True},
                {"categoria_id": cat_c["id"], "es_principal": True},
            ]
        },
    )
    assert multiple_principal.status_code == 400

    duplicates = await client.put(
        f"{PRODUCTS_BASE}/{product['id']}/categorias",
        headers=headers,
        json={"categorias": [{"categoria_id": cat_a["id"]}, {"categoria_id": cat_a["id"]}]},
    )
    assert duplicates.status_code == 400

    unknown = await client.put(
        f"{PRODUCTS_BASE}/{product['id']}/categorias",
        headers=headers,
        json={"categorias": [{"categoria_id": 999999, "es_principal": True}]},
    )
    assert unknown.status_code == 400

    soft_deleted_cat = await create_categoria(client, headers, "Eliminada")
    assert (
        await client.delete(f"{CATEGORIES_BASE}/{soft_deleted_cat['id']}", headers=headers)
    ).status_code == 204
    deleted_cat = await client.put(
        f"{PRODUCTS_BASE}/{product['id']}/categorias",
        headers=headers,
        json={"categorias": [{"categoria_id": soft_deleted_cat["id"], "es_principal": True}]},
    )
    assert deleted_cat.status_code == 400

    unchanged = await client.get(f"{PRODUCTS_BASE}/{product['id']}", headers=headers)
    assert [item["id"] for item in unchanged.json()["categorias"]] == [cat_b["id"]]

    cleared = await client.put(
        f"{PRODUCTS_BASE}/{product['id']}/categorias", headers=headers, json={"categorias": []}
    )
    assert cleared.status_code == 200
    assert cleared.json()["categorias"] == []

    missing_product = await client.put(
        f"{PRODUCTS_BASE}/999999/categorias", headers=headers, json={"categorias": []}
    )
    assert missing_product.status_code == 404


@pytest.mark.asyncio
async def test_replace_ingredients_rules_and_historical_soft_deleted(client):
    _, headers = await seed_manager()
    leche = await create_ingrediente(client, headers, "Leche", es_alergeno=True)
    huevo = await create_ingrediente(client, headers, "Huevo", es_alergeno=True)
    sal = await create_ingrediente(client, headers, "Sal", es_alergeno=False)
    product = await create_producto(
        client,
        headers,
        nombre="Producto",
        ingredientes=[
            {"ingrediente_id": leche["id"], "es_removible": True},
            {"ingrediente_id": sal["id"], "es_removible": False},
        ],
    )

    replaced = await client.put(
        f"{PRODUCTS_BASE}/{product['id']}/ingredientes",
        headers=headers,
        json={
            "ingredientes": [
                {"ingrediente_id": leche["id"], "es_removible": False},
                {"ingrediente_id": huevo["id"], "es_removible": True},
            ]
        },
    )
    assert replaced.status_code == 200
    ingredients = replaced.json()["ingredientes"]
    assert {item["id"] for item in ingredients} == {leche["id"], huevo["id"]}
    leche_row = next(item for item in ingredients if item["id"] == leche["id"])
    assert leche_row["es_alergeno"] is True
    assert leche_row["es_removible"] is False

    duplicates = await client.put(
        f"{PRODUCTS_BASE}/{product['id']}/ingredientes",
        headers=headers,
        json={"ingredientes": [{"ingrediente_id": leche["id"]}, {"ingrediente_id": leche["id"]}]},
    )
    assert duplicates.status_code == 400

    # Deleting Leche while associated with an active product is blocked with 409.
    blocked_delete = await client.delete(f"{INGREDIENTS_BASE}/{leche['id']}", headers=headers)
    assert blocked_delete.status_code == 409
    assert blocked_delete.json()["type"] == "urn:foodstore:error:ingredient-in-use"

    # Unassociated ingredient Sal can be soft-deleted and cannot be associated afterwards.
    assert (await client.delete(f"{INGREDIENTS_BASE}/{sal['id']}", headers=headers)).status_code == 204

    other = await create_producto(client, headers, nombre="Otro")
    rejected = await client.put(
        f"{PRODUCTS_BASE}/{other['id']}/ingredientes",
        headers=headers,
        json={"ingredientes": [{"ingrediente_id": sal["id"], "es_removible": True}]},
    )
    assert rejected.status_code == 400
    rejected_hint = await client.put(
        f"{PRODUCTS_BASE}/{other['id']}/ingredientes",
        headers=headers,
        json={"ingredientes": [{"ingrediente_id": 999999, "es_removible": True}]},
    )
    assert rejected_hint.status_code == 400

    other_detail = await client.get(f"{PRODUCTS_BASE}/{other['id']}", headers=headers)
    assert other_detail.json()["ingredientes"] == []

    # Defense in depth: if an ingredient is soft-deleted directly in DB, product detail hides it.
    from app.core.uow import UnitOfWork

    async with UnitOfWork() as uow:
        leche_entity = await uow.ingredientes.get_by_id_active(leche["id"])
        assert leche_entity is not None
        await uow.ingredientes.soft_delete(leche_entity)

    detail_after_direct_delete = await client.get(f"{PRODUCTS_BASE}/{product['id']}", headers=headers)
    assert detail_after_direct_delete.status_code == 200
    assert {item["id"] for item in detail_after_direct_delete.json()["ingredientes"]} == {huevo["id"]}

    missing_product = await client.put(
        f"{PRODUCTS_BASE}/999999/ingredientes", headers=headers, json={"ingredientes": []}
    )
    assert missing_product.status_code == 404


@pytest.mark.asyncio
async def test_create_and_update_validate_associations(client):
    _, headers = await seed_manager()
    cat = await create_categoria(client, headers, "Bebidas")
    ing = await create_ingrediente(client, headers, "Leche")

    bad_create = await client.post(
        PRODUCTS_BASE,
        headers=headers,
        json=product_payload(categorias=[{"categoria_id": 999999, "es_principal": True}]),
    )
    assert bad_create.status_code == 400

    product = await create_producto(client, headers, nombre="Valido")
    bad_update = await client.put(
        f"{PRODUCTS_BASE}/{product['id']}",
        headers=headers,
        json={
            **product_payload(),
            "categorias": [{"categoria_id": cat["id"], "es_principal": True}],
            "ingredientes": [{"ingrediente_id": 999999, "es_removible": True}],
        },
    )
    assert bad_update.status_code == 400

    unchanged = await client.get(f"{PRODUCTS_BASE}/{product['id']}", headers=headers)
    assert unchanged.json()["categorias"] == []
    assert unchanged.json()["ingredientes"] == []

    good_update = await client.put(
        f"{PRODUCTS_BASE}/{product['id']}",
        headers=headers,
        json={
            **product_payload(),
            "categorias": [{"categoria_id": cat["id"], "es_principal": True}],
            "ingredientes": [{"ingrediente_id": ing["id"], "es_removible": False}],
        },
    )
    assert good_update.status_code == 200
    assert [item["id"] for item in good_update.json()["categorias"]] == [cat["id"]]
    assert [item["id"] for item in good_update.json()["ingredientes"]] == [ing["id"]]


@pytest.mark.asyncio
async def test_availability_toggle(client):
    _, headers = await seed_manager()
    product = await create_producto(client, headers, nombre="Agua", stock_cantidad=0)

    hidden = await client.patch(
        f"{PRODUCTS_BASE}/{product['id']}/disponibilidad",
        headers=headers,
        json={"disponible": False},
    )
    assert hidden.status_code == 200
    assert hidden.json()["disponible"] is False
    assert hidden.json()["stock_cantidad"] == 0
    assert (await client.get(PRODUCTS_BASE)).json()["total"] == 0
    assert (await client.get(f"{PRODUCTS_BASE}/{product['id']}")).status_code == 404

    shown = await client.patch(
        f"{PRODUCTS_BASE}/{product['id']}/disponibilidad",
        headers=headers,
        json={"disponible": True},
    )
    assert shown.status_code == 200
    assert shown.json()["disponible"] is True
    assert shown.json()["stock_cantidad"] == 0
    public = await client.get(f"{PRODUCTS_BASE}/{product['id']}")
    assert public.status_code == 200
    assert public.json()["hay_stock"] is False
    assert "stock_cantidad" not in public.json()


@pytest.mark.asyncio
async def test_availability_invalid_payload_and_missing_or_deleted(client):
    _, headers = await seed_manager()
    product = await create_producto(client, headers, nombre="Agua")
    assert (await client.delete(f"{PRODUCTS_BASE}/{product['id']}", headers=headers)).status_code == 204

    for payload in ({}, {"disponible": True, "extra": 1}, {"disponible": "maybe"}):
        invalid = await client.patch(
            f"{PRODUCTS_BASE}/{product['id']}/disponibilidad", headers=headers, json=payload
        )
        assert invalid.status_code == 400

    for product_id in (product["id"], 999999):
        missing = await client.patch(
            f"{PRODUCTS_BASE}/{product_id}/disponibilidad",
            headers=headers,
            json={"disponible": False},
        )
        assert missing.status_code == 404


@pytest.mark.asyncio
async def test_stock_adjustments_increment_and_absolute(client):
    _, headers = await seed_manager()
    product = await create_producto(client, headers, nombre="Agua", stock_cantidad=10)

    increased = await client.patch(
        f"{PRODUCTS_BASE}/{product['id']}/stock", headers=headers, json={"cantidad": 5}
    )
    assert increased.status_code == 200
    assert increased.json()["stock_cantidad"] == 15

    decreased = await client.patch(
        f"{PRODUCTS_BASE}/{product['id']}/stock",
        headers=headers,
        json={"cantidad": -4, "operacion": "incremento"},
    )
    assert decreased.status_code == 200
    assert decreased.json()["stock_cantidad"] == 11

    absolute = await client.patch(
        f"{PRODUCTS_BASE}/{product['id']}/stock",
        headers=headers,
        json={"cantidad": 0, "operacion": "absoluto"},
    )
    assert absolute.status_code == 200
    assert absolute.json()["stock_cantidad"] == 0

    absolute_again = await client.patch(
        f"{PRODUCTS_BASE}/{product['id']}/stock",
        headers=headers,
        json={"cantidad": 7, "operacion": "absoluto"},
    )
    assert absolute_again.status_code == 200
    assert absolute_again.json()["stock_cantidad"] == 7


@pytest.mark.asyncio
async def test_stock_negative_result_returns_409_and_leaves_stock_unchanged(client):
    _, headers = await seed_manager()
    product = await create_producto(client, headers, nombre="Agua", stock_cantidad=5)

    response = await client.patch(
        f"{PRODUCTS_BASE}/{product['id']}/stock", headers=headers, json={"cantidad": -6}
    )
    assert response.status_code == 409
    assert response.headers["content-type"].startswith("application/problem+json")
    assert response.json()["status"] == 409

    detail = await client.get(f"{PRODUCTS_BASE}/{product['id']}", headers=headers)
    assert detail.json()["stock_cantidad"] == 5


@pytest.mark.asyncio
async def test_stock_schema_validation_and_missing_or_deleted(client):
    _, headers = await seed_manager()
    product = await create_producto(client, headers, nombre="Agua", stock_cantidad=5)

    invalid_payloads = [
        {"cantidad": -1, "operacion": "absoluto"},
        {"cantidad": 1.5},
        {"cantidad": "1"},
        {"cantidad": 1, "operacion": "restar"},
        {"cantidad": 1, "extra": True},
        {},
    ]
    for payload in invalid_payloads:
        response = await client.patch(
            f"{PRODUCTS_BASE}/{product['id']}/stock", headers=headers, json=payload
        )
        assert response.status_code == 400, payload
        assert response.headers["content-type"].startswith("application/problem+json")

    still = await client.get(f"{PRODUCTS_BASE}/{product['id']}", headers=headers)
    assert still.json()["stock_cantidad"] == 5

    assert (await client.delete(f"{PRODUCTS_BASE}/{product['id']}", headers=headers)).status_code == 204
    for product_id in (product["id"], 999999):
        missing = await client.patch(
            f"{PRODUCTS_BASE}/{product_id}/stock", headers=headers, json={"cantidad": 1}
        )
        assert missing.status_code == 404

    deleted_detail = await client.get(
        f"{PRODUCTS_BASE}/{product['id']}", headers=headers, params={"incluir_eliminados": "true"}
    )
    assert deleted_detail.json()["stock_cantidad"] == 5


@pytest.mark.asyncio
async def test_concurrent_decrements_cannot_overdraw(client):
    _, headers = await seed_manager()
    product = await create_producto(client, headers, nombre="Escaso", stock_cantidad=1)

    responses = await asyncio.gather(
        client.patch(f"{PRODUCTS_BASE}/{product['id']}/stock", headers=headers, json={"cantidad": -1}),
        client.patch(f"{PRODUCTS_BASE}/{product['id']}/stock", headers=headers, json={"cantidad": -1}),
    )
    statuses = sorted(response.status_code for response in responses)
    assert statuses == [200, 409]

    detail = await client.get(f"{PRODUCTS_BASE}/{product['id']}", headers=headers)
    assert detail.json()["stock_cantidad"] == 0


@pytest.mark.asyncio
async def test_mutations_require_auth_and_management_role(client):
    _, stock_headers = await seed_manager()
    client_id = await seed_user(email="client@example.com", roles=("CLIENT",))
    client_headers = auth_headers(client_id, "client@example.com", ("CLIENT",))
    product = await create_producto(client, stock_headers, nombre="Agua")

    mutations = [
        ("post", PRODUCTS_BASE, product_payload()),
        ("put", f"{PRODUCTS_BASE}/{product['id']}", product_payload()),
        ("delete", f"{PRODUCTS_BASE}/{product['id']}", None),
        ("put", f"{PRODUCTS_BASE}/{product['id']}/categorias", {"categorias": []}),
        ("put", f"{PRODUCTS_BASE}/{product['id']}/ingredientes", {"ingredientes": []}),
        ("patch", f"{PRODUCTS_BASE}/{product['id']}/disponibilidad", {"disponible": True}),
        ("patch", f"{PRODUCTS_BASE}/{product['id']}/stock", {"cantidad": 1}),
    ]

    for method, path, payload in mutations:
        kwargs = {"json": payload} if payload is not None else {}
        unauthenticated = await client.request(method, path, **kwargs)
        assert unauthenticated.status_code == 401, (method, path)
        assert unauthenticated.headers["content-type"].startswith("application/problem+json")

        forbidden = await client.request(method, path, headers=client_headers, **kwargs)
        assert forbidden.status_code == 403, (method, path)
        assert forbidden.headers["content-type"].startswith("application/problem+json")

    still = await client.get(f"{PRODUCTS_BASE}/{product['id']}", headers=stock_headers)
    assert still.status_code == 200
    assert still.json()["stock_cantidad"] == 0


@pytest.mark.asyncio
async def test_admin_role_can_mutate(client):
    _, admin_headers = await seed_manager("admin@example.com", ("ADMIN",))
    created = await create_producto(client, admin_headers, nombre="Admin Product")
    updated = await client.put(
        f"{PRODUCTS_BASE}/{created['id']}", headers=admin_headers, json=product_payload(nombre="Admin Updated")
    )
    assert updated.status_code == 200
    assert updated.json()["nombre"] == "Admin Updated"


@pytest.mark.asyncio
async def test_producto_preserves_ampersand_and_rejects_unsafe_imagen_url(client):
    _, headers = await seed_manager()

    bad = await client.post(
        PRODUCTS_BASE,
        headers=headers,
        json=product_payload(imagen_url="javascript:alert(1)"),
    )
    assert bad.status_code == 400

    bad_data = await client.post(
        PRODUCTS_BASE,
        headers=headers,
        json=product_payload(imagen_url="data:image/svg+xml,<svg/>"),
    )
    assert bad_data.status_code == 400

    ok = await client.post(
        PRODUCTS_BASE,
        headers=headers,
        json=product_payload(
            nombre="Mac & Cheese",
            descripcion="<b>Cremoso</b> & casero",
            imagen_url="https://example.com/mac.png?w=800&q=80",
        ),
    )
    assert ok.status_code == 201
    body = ok.json()
    assert body["nombre"] == "Mac & Cheese"
    assert body["descripcion"] == "Cremoso & casero"
    assert body["imagen_url"] == "https://example.com/mac.png?w=800&q=80"


@pytest.mark.asyncio
async def test_productos_edge_case_query_and_path_bounds_return_400(client):
    _, headers = await seed_manager()

    superscript = await client.get(PRODUCTS_BASE, params={"excluir_alergenos": "²"})
    assert superscript.status_code == 400

    overflow_allergen = await client.get(
        PRODUCTS_BASE,
        params={"excluir_alergenos": "9223372036854775808"},
    )
    assert overflow_allergen.status_code == 400

    too_many_allergens = await client.get(
        PRODUCTS_BASE,
        params={"excluir_alergenos": ",".join(str(i) for i in range(1, 52))},
    )
    assert too_many_allergens.status_code == 400

    big_id = await client.get(f"{PRODUCTS_BASE}/9223372036854775808")
    assert big_id.status_code == 400

    big_stock = await client.post(
        PRODUCTS_BASE,
        headers=headers,
        json=product_payload(stock_cantidad=2_147_483_648),
    )
    assert big_stock.status_code == 400
