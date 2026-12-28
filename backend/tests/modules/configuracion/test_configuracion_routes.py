from __future__ import annotations

import pytest

from app.core.uow import UnitOfWork
from tests.modules.configuracion.conftest import (
    CONFIG_BASE,
    auth_headers,
    seed_config_user,
)

DEFAULT_ITEMS = [
    {
        "clave": "costo_envio",
        "valor": "50.00",
        "tipo": "decimal",
        "actualizado_por_id": None,
        "actualizado_por": None,
        "actualizado_en": None,
    },
    {
        "clave": "horario_atencion",
        "valor": "Lunes a domingo de 09:00 a 23:00",
        "tipo": "texto",
        "actualizado_por_id": None,
        "actualizado_por": None,
        "actualizado_en": None,
    },
    {
        "clave": "mensaje_sistema",
        "valor": "Bienvenido a Food Store",
        "tipo": "texto",
        "actualizado_por_id": None,
        "actualizado_por": None,
        "actualizado_en": None,
    },
    {
        "clave": "zona_entrega",
        "valor": "Ciudad Autónoma de Buenos Aires",
        "tipo": "texto",
        "actualizado_por_id": None,
        "actualizado_por": None,
        "actualizado_en": None,
    },
]


async def _admin(
    email: str = "admin@example.com",
    *,
    nombre: str = "Ada",
    apellido: str = "Lovelace",
) -> tuple[int, dict[str, str]]:
    user_id = await seed_config_user(
        email=email,
        roles=("ADMIN",),
        nombre=nombre,
        apellido=apellido,
    )
    return user_id, auth_headers(user_id, email, ("ADMIN",))


def _error_fields(body: dict) -> list[str]:
    return [error["field"] for error in body.get("errors", [])]


def _items_by_key(body: dict) -> dict[str, dict]:
    return {item["clave"]: item for item in body["items"]}


async def _stored_rows() -> dict[str, str]:
    async with UnitOfWork() as uow:
        return {row.clave: row.valor for row in await uow.configuracion.list_all()}


@pytest.mark.asyncio
async def test_openapi_registers_configuracion_paths(client):
    response = await client.get("/openapi.json")

    assert response.status_code == 200
    operation = response.json()["paths"][CONFIG_BASE]
    assert set(operation) >= {"get", "put"}
    for method in ("get", "put"):
        responses = operation[method]["responses"]
        assert "400" in responses
        assert "422" not in responses


@pytest.mark.asyncio
async def test_endpoints_require_authentication(client):
    payload = {"items": [{"clave": "costo_envio", "valor": "60"}]}

    get_response = await client.get(CONFIG_BASE)
    put_response = await client.put(CONFIG_BASE, json=payload)
    invalid_token_response = await client.get(
        CONFIG_BASE,
        headers={"Authorization": "Bearer not-a-valid-token"},
    )

    for response in (get_response, put_response, invalid_token_response):
        assert response.status_code == 401
        assert response.headers["content-type"].startswith("application/problem+json")
        assert response.json()["status"] == 401
    assert await _stored_rows() == {}


@pytest.mark.asyncio
async def test_public_configuracion_endpoint_returns_flat_object_without_auth(client):
    anon = await client.get("/api/v1/configuracion/publica")
    assert anon.status_code == 200
    body = anon.json()
    assert body == {
        "costo_envio": 50.0,
        "horario_atencion": "Lunes a domingo de 09:00 a 23:00",
        "mensaje_sistema": "Bienvenido a Food Store",
        "zona_entrega": "Ciudad Autónoma de Buenos Aires",
    }
    assert isinstance(body["costo_envio"], float)

    _, admin_headers = await _admin()
    update = await client.put(
        CONFIG_BASE,
        headers=admin_headers,
        json={
            "items": [
                {"clave": "costo_envio", "valor": "120.5"},
                {"clave": "mensaje_sistema", "valor": "Hoy envío promo"},
            ]
        },
    )
    assert update.status_code == 200

    after = await client.get("/api/v1/configuracion/publica")
    assert after.status_code == 200
    assert after.json()["costo_envio"] == 120.5
    assert after.json()["mensaje_sistema"] == "Hoy envío promo"
    assert set(after.json()) == {
        "costo_envio",
        "horario_atencion",
        "mensaje_sistema",
        "zona_entrega",
    }


@pytest.mark.asyncio
async def test_public_configuracion_falls_back_and_admin_put_repairs_corrupt_row(client):
    admin_id, admin_headers = await _admin()
    async with UnitOfWork() as uow:
        await uow.configuracion.upsert("costo_envio", "corrupto", actor_id=admin_id)

    public = await client.get("/api/v1/configuracion/publica")
    assert public.status_code == 200
    assert public.json()["costo_envio"] == 50.0

    repair = await client.put(
        CONFIG_BASE,
        headers=admin_headers,
        json={"items": [{"clave": "costo_envio", "valor": "50.00"}]},
    )
    assert repair.status_code == 200
    assert await _stored_rows() == {"costo_envio": "50.00"}


@pytest.mark.asyncio
@pytest.mark.parametrize("role", ["CLIENT", "STOCK", "PEDIDOS"])
async def test_non_admin_roles_are_forbidden_and_change_nothing(client, role):
    email = f"{role.lower()}@example.com"
    user_id = await seed_config_user(email=email, roles=(role,))
    headers = auth_headers(user_id, email, (role,))

    get_response = await client.get(CONFIG_BASE, headers=headers)
    put_response = await client.put(
        CONFIG_BASE,
        headers=headers,
        json={"items": [{"clave": "costo_envio", "valor": "60"}]},
    )

    for response in (get_response, put_response):
        assert response.status_code == 403
        assert response.headers["content-type"].startswith("application/problem+json")
        assert "items" not in response.json()
    assert await _stored_rows() == {}


@pytest.mark.asyncio
async def test_admin_get_returns_catalog_defaults_with_null_audit(client):
    _, headers = await _admin()

    response = await client.get(CONFIG_BASE, headers=headers)

    assert response.status_code == 200
    assert response.json() == {"items": DEFAULT_ITEMS}


@pytest.mark.asyncio
async def test_admin_put_normalizes_decimal_and_returns_full_list_with_audit(client):
    admin_id, headers = await _admin()

    response = await client.put(
        CONFIG_BASE,
        headers=headers,
        json={"items": [{"clave": "costo_envio", "valor": "60"}]},
    )

    assert response.status_code == 200
    body = response.json()
    assert [item["clave"] for item in body["items"]] == [
        "costo_envio",
        "horario_atencion",
        "mensaje_sistema",
        "zona_entrega",
    ]
    by_key = _items_by_key(body)
    assert by_key["costo_envio"]["valor"] == "60.00"
    assert by_key["costo_envio"]["tipo"] == "decimal"
    assert by_key["costo_envio"]["actualizado_por_id"] == admin_id
    assert by_key["costo_envio"]["actualizado_por"] == "Ada Lovelace"
    assert by_key["costo_envio"]["actualizado_en"] is not None
    assert by_key["horario_atencion"] == DEFAULT_ITEMS[1]
    assert by_key["mensaje_sistema"] == DEFAULT_ITEMS[2]
    assert by_key["zona_entrega"] == DEFAULT_ITEMS[3]

    get_response = await client.get(CONFIG_BASE, headers=headers)
    assert get_response.status_code == 200
    assert get_response.json() == body
    assert await _stored_rows() == {"costo_envio": "60.00"}


@pytest.mark.asyncio
async def test_admin_put_rejects_unknown_key_and_persists_nothing(client):
    _, headers = await _admin()

    response = await client.put(
        CONFIG_BASE,
        headers=headers,
        json={"items": [{"clave": "desconocida", "valor": "x"}]},
    )

    assert response.status_code == 400
    assert response.headers["content-type"].startswith("application/problem+json")
    body = response.json()
    assert body["detail"] == "Invalid configuration data."
    assert _error_fields(body) == ["items.0.clave"]
    assert await _stored_rows() == {}


@pytest.mark.asyncio
async def test_admin_put_rejects_duplicate_key(client):
    _, headers = await _admin()

    response = await client.put(
        CONFIG_BASE,
        headers=headers,
        json={
            "items": [
                {"clave": "costo_envio", "valor": "60.00"},
                {"clave": "costo_envio", "valor": "70.00"},
            ]
        },
    )

    assert response.status_code == 400
    assert _error_fields(response.json()) == ["items.1.clave"]
    assert await _stored_rows() == {}


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "payload",
    [
        {"clave": "costo_envio", "valor": "-1"},
        {"clave": "costo_envio", "valor": "1.234"},
        {"clave": "costo_envio", "valor": "abc"},
        {"clave": "costo_envio", "valor": "100000000"},
        {"clave": "zona_entrega", "valor": ""},
        {"clave": "zona_entrega", "valor": "   "},
        {"clave": "zona_entrega", "valor": "a" * 201},
    ],
)
async def test_admin_put_rejects_invalid_values(client, payload):
    _, headers = await _admin()

    response = await client.put(CONFIG_BASE, headers=headers, json={"items": [payload]})

    assert response.status_code == 400
    body = response.json()
    assert _error_fields(body) == ["items.0.valor"]
    assert await _stored_rows() == {}


@pytest.mark.asyncio
async def test_admin_put_rejects_empty_list_and_unknown_fields(client):
    _, headers = await _admin()

    empty = await client.put(CONFIG_BASE, headers=headers, json={"items": []})
    extra_top = await client.put(
        CONFIG_BASE,
        headers=headers,
        json={"items": [{"clave": "costo_envio", "valor": "60"}], "extra": 1},
    )
    extra_item = await client.put(
        CONFIG_BASE,
        headers=headers,
        json={"items": [{"clave": "costo_envio", "valor": "60", "otro": 1}]},
    )
    missing_items = await client.put(CONFIG_BASE, headers=headers, json={})

    for response in (empty, extra_top, extra_item, missing_items):
        assert response.status_code == 400
        assert response.headers["content-type"].startswith("application/problem+json")
        assert response.json()["status"] == 400
    assert _error_fields(empty.json()) == ["body.items"]
    assert _error_fields(extra_top.json()) == ["body.extra"]
    assert _error_fields(extra_item.json()) == ["body.items.0.otro"]
    assert _error_fields(missing_items.json()) == ["body.items"]
    assert await _stored_rows() == {}


@pytest.mark.asyncio
async def test_admin_put_atomic_failure_persists_nothing(client):
    first_id, first_headers = await _admin("first@example.com", nombre="Grace", apellido="Hopper")
    _, second_headers = await _admin("second@example.com", nombre="Alan", apellido="Turing")

    seeded = await client.put(
        CONFIG_BASE,
        headers=first_headers,
        json={"items": [{"clave": "zona_entrega", "valor": "Rosario"}]},
    )
    assert seeded.status_code == 200
    before = _items_by_key(seeded.json())["zona_entrega"]

    failed = await client.put(
        CONFIG_BASE,
        headers=second_headers,
        json={
            "items": [
                {"clave": "zona_entrega", "valor": "Cordoba"},
                {"clave": "costo_envio", "valor": "-5"},
            ]
        },
    )

    assert failed.status_code == 400
    assert _error_fields(failed.json()) == ["items.1.valor"]

    fetched = await client.get(CONFIG_BASE, headers=second_headers)
    assert fetched.status_code == 200
    after = _items_by_key(fetched.json())["zona_entrega"]
    assert after == before
    assert after["valor"] == "Rosario"
    assert after["actualizado_por_id"] == first_id
    assert after["actualizado_por"] == "Grace Hopper"
    assert after["actualizado_en"] is not None
    assert await _stored_rows() == {"zona_entrega": "Rosario"}


@pytest.mark.asyncio
async def test_admin_put_updates_multiple_keys_and_preserves_unchanged_audit(client):
    first_id, first_headers = await _admin("first@example.com", nombre="Grace", apellido="Hopper")
    second_id, second_headers = await _admin("second@example.com", nombre="Alan", apellido="Turing")

    first_response = await client.put(
        CONFIG_BASE,
        headers=first_headers,
        json={
            "items": [
                {"clave": "costo_envio", "valor": "75"},
                {"clave": "zona_entrega", "valor": "Rosario"},
            ]
        },
    )
    assert first_response.status_code == 200
    first_cost = _items_by_key(first_response.json())["costo_envio"]
    assert first_cost["valor"] == "75.00"
    assert first_cost["actualizado_por_id"] == first_id
    original_timestamp = first_cost["actualizado_en"]

    second_response = await client.put(
        CONFIG_BASE,
        headers=second_headers,
        json={
            "items": [
                {"clave": "costo_envio", "valor": "75.00"},
                {"clave": "mensaje_sistema", "valor": "Promo de verano"},
            ]
        },
    )

    assert second_response.status_code == 200
    by_key = _items_by_key(second_response.json())
    assert by_key["costo_envio"]["actualizado_por_id"] == first_id
    assert by_key["costo_envio"]["actualizado_por"] == "Grace Hopper"
    assert by_key["costo_envio"]["actualizado_en"] == original_timestamp
    assert by_key["zona_entrega"]["actualizado_por_id"] == first_id
    assert by_key["mensaje_sistema"]["valor"] == "Promo de verano"
    assert by_key["mensaje_sistema"]["actualizado_por_id"] == second_id
    assert by_key["mensaje_sistema"]["actualizado_por"] == "Alan Turing"
    assert by_key["mensaje_sistema"]["actualizado_en"] is not None
    assert await _stored_rows() == {
        "costo_envio": "75.00",
        "mensaje_sistema": "Promo de verano",
        "zona_entrega": "Rosario",
    }


@pytest.mark.asyncio
async def test_admin_put_sanitizes_html_and_control_chars_preserving_ampersand(client):
    _, headers = await _admin()

    response = await client.put(
        CONFIG_BASE,
        headers=headers,
        json={
            "items": [
                {"clave": "mensaje_sistema", "valor": "<b>Promo</b>\x00 Mac & Cheese\u202e!"},
            ]
        },
    )

    assert response.status_code == 200
    mensaje = _items_by_key(response.json())["mensaje_sistema"]["valor"]
    assert mensaje == "Promo Mac & Cheese!"
    assert await _stored_rows() == {"mensaje_sistema": "Promo Mac & Cheese!"}


@pytest.mark.asyncio
async def test_admin_put_rejects_non_ascii_decimal_digits(client):
    _, headers = await _admin()

    response = await client.put(
        CONFIG_BASE,
        headers=headers,
        json={"items": [{"clave": "costo_envio", "valor": "٥٠.٢٥"}]},
    )

    assert response.status_code == 400
    assert _error_fields(response.json()) == ["items.0.valor"]
