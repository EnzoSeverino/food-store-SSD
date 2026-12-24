from __future__ import annotations

import os
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

import pytest

from tests.modules.metricas.conftest import (
    METRICAS_BASE,
    auth_headers,
    create_order,
    create_product,
    seed_catalogs,
    seed_user,
)

METRICAS_PATHS = (
    "/resumen",
    "/ventas",
    "/productos-top",
    "/pedidos-por-estado",
)

RESUMEN_FIELDS = {
    "desde",
    "hasta",
    "total_ventas",
    "cantidad_pedidos",
    "pendientes_cantidad",
    "pendientes_monto",
    "usuarios_registrados",
    "pedidos_por_estado",
    "productos_top",
}
PRODUCTO_TOP_FIELDS = {"producto_id", "nombre", "cantidad_vendida", "ingreso_total"}
ESTADO_ITEM_FIELDS = {"estado_codigo", "cantidad"}
VENTA_PUNTO_FIELDS = {"periodo", "monto_total", "cantidad_pedidos"}
ESTADO_ORDER = ["PENDIENTE", "CONFIRMADO", "EN_PREP", "EN_CAMINO", "ENTREGADO"]


def _dt(year: int, month: int, day: int, hour: int = 12, minute: int = 0) -> datetime:
    return datetime(year, month, day, hour, minute, tzinfo=timezone.utc)


async def _admin(email: str = "admin@example.com") -> tuple[int, str]:
    user_id = await seed_user(
        email=email,
        roles=("ADMIN",),
        created_at=_dt(2025, 1, 1),
    )
    return user_id, email


def _error_fields(body: dict) -> list[str]:
    return [error["field"] for error in body.get("errors", [])]


@pytest.mark.asyncio
async def test_openapi_registers_metricas_paths_and_parameters(client):
    response = await client.get("/openapi.json")

    assert response.status_code == 200
    paths = response.json()["paths"]
    for suffix in METRICAS_PATHS:
        path = f"{METRICAS_BASE}{suffix}"
        assert path in paths
        operation = paths[path]["get"]
        params = {param["name"] for param in operation.get("parameters", [])}
        assert {"desde", "hasta"} <= params
        assert "400" in operation["responses"]
        assert "422" not in operation["responses"]

    ventas_params = {
        param["name"] for param in paths[f"{METRICAS_BASE}/ventas"]["get"]["parameters"]
    }
    ranking_params = {
        param["name"] for param in paths[f"{METRICAS_BASE}/productos-top"]["get"]["parameters"]
    }
    assert "granularidad" in ventas_params
    assert "top" in ranking_params


def test_alembic_has_single_head():
    backend_dir = Path(__file__).resolve().parents[3]
    env = os.environ.copy()
    result = subprocess.run(
        [sys.executable, "-m", "alembic", "heads"],
        cwd=backend_dir,
        env=env,
        check=True,
        capture_output=True,
        text=True,
    )

    heads = [line.strip() for line in result.stdout.splitlines() if line.strip()]
    assert len(heads) == 1
    assert heads[0].endswith("(head)")


@pytest.mark.asyncio
async def test_resumen_returns_period_metrics_and_top_five(client):
    await seed_catalogs()
    admin_id, admin_email = await _admin()
    in_range = await seed_user(
        email="active@example.com", created_at=_dt(2026, 1, 5), activo=True
    )
    inactive = await seed_user(
        email="inactive@example.com", created_at=_dt(2026, 1, 6), activo=False
    )
    await seed_user(email="deleted@example.com", created_at=_dt(2026, 1, 7), deleted=True)
    await seed_user(email="after@example.com", created_at=_dt(2026, 2, 5))

    products = []
    for nombre, precio in (
        ("Uno", "10.00"),
        ("Dos", "20.00"),
        ("Tres", "30.00"),
        ("Cuatro", "40.00"),
        ("Cinco", "50.00"),
        ("Seis", "60.00"),
    ):
        products.append(await create_product(nombre, precio=precio))

    lines = [
        {"producto_id": products[0].id, "cantidad": 6},
        {"producto_id": products[1].id, "cantidad": 5},
        {"producto_id": products[2].id, "cantidad": 4},
        {"producto_id": products[3].id, "cantidad": 3},
        {"producto_id": products[4].id, "cantidad": 2},
        {"producto_id": products[5].id, "cantidad": 1},
    ]
    await create_order(
        in_range,
        estado="ENTREGADO",
        lines=lines,
        total="560.00",
        created_at=_dt(2026, 1, 10),
    )
    await create_order(
        in_range,
        estado="PENDIENTE",
        lines=[{"producto_id": products[0].id, "cantidad": 1, "precio_snapshot": "10.00"}],
        total="39.50",
        created_at=_dt(2026, 1, 20),
    )
    await create_order(
        in_range,
        estado="CANCELADO",
        lines=[{"producto_id": products[5].id, "cantidad": 100}],
        total="999.00",
        created_at=_dt(2026, 1, 15),
    )
    await create_order(
        in_range,
        estado="ENTREGADO",
        lines=[{"producto_id": products[5].id, "cantidad": 100}],
        total="1000.00",
        created_at=_dt(2026, 2, 1),
    )

    response = await client.get(
        f"{METRICAS_BASE}/resumen",
        params={"desde": "2026-01-01", "hasta": "2026-01-31"},
        headers=auth_headers(admin_id, admin_email),
    )

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("application/json")
    body = response.json()
    assert set(body) == RESUMEN_FIELDS
    assert body["desde"] == "2026-01-01"
    assert body["hasta"] == "2026-01-31"
    assert body["total_ventas"] == 560.0
    assert body["cantidad_pedidos"] == 1
    assert body["pendientes_cantidad"] == 1
    assert body["pendientes_monto"] == 39.5
    assert body["usuarios_registrados"] == 2
    assert body["pedidos_por_estado"] == [
        {"estado_codigo": "PENDIENTE", "cantidad": 1},
        {"estado_codigo": "CONFIRMADO", "cantidad": 0},
        {"estado_codigo": "EN_PREP", "cantidad": 0},
        {"estado_codigo": "EN_CAMINO", "cantidad": 0},
        {"estado_codigo": "ENTREGADO", "cantidad": 1},
    ]
    assert [item["nombre"] for item in body["productos_top"]] == [
        "Uno",
        "Dos",
        "Tres",
        "Cuatro",
        "Cinco",
    ]
    assert len(body["productos_top"]) == 5
    assert body["productos_top"][0] == {
        "producto_id": products[0].id,
        "nombre": "Uno",
        "cantidad_vendida": 6,
        "ingreso_total": 60.0,
    }
    for item in body["productos_top"]:
        assert set(item) == PRODUCTO_TOP_FIELDS
        assert isinstance(item["ingreso_total"], float)
    for item in body["pedidos_por_estado"]:
        assert set(item) == ESTADO_ITEM_FIELDS

    unbounded = await client.get(
        f"{METRICAS_BASE}/resumen",
        headers=auth_headers(admin_id, admin_email),
    )

    assert unbounded.status_code == 200
    unbounded_body = unbounded.json()
    assert unbounded_body["desde"] is None
    assert unbounded_body["hasta"] is None
    assert unbounded_body["total_ventas"] == 1560.0
    assert unbounded_body["cantidad_pedidos"] == 2
    assert unbounded_body["pendientes_cantidad"] == 1
    assert unbounded_body["pendientes_monto"] == 39.5
    assert unbounded_body["usuarios_registrados"] == 4
    assert unbounded_body["productos_top"][0]["nombre"] == "Seis"
    assert unbounded_body["productos_top"][0]["cantidad_vendida"] == 101


@pytest.mark.asyncio
async def test_ventas_returns_grouped_evolution_with_granularity_and_defaults(client):
    await seed_catalogs()
    admin_id, admin_email = await _admin()
    owner_id = await seed_user(email="owner@example.com", created_at=_dt(2025, 1, 1))
    product = await create_product("Milanesa", precio="10.00")

    await create_order(
        owner_id,
        estado="ENTREGADO",
        lines=[{"producto_id": product.id}],
        total="100.00",
        created_at=_dt(2026, 1, 1, 12, 0),
    )
    await create_order(
        owner_id,
        estado="PENDIENTE",
        lines=[{"producto_id": product.id}],
        total="50.00",
        created_at=_dt(2026, 1, 4, 23, 59),
    )
    await create_order(
        owner_id,
        estado="CONFIRMADO",
        lines=[{"producto_id": product.id}],
        total="70.00",
        created_at=_dt(2026, 1, 5, 12, 0),
    )
    await create_order(
        owner_id,
        estado="CANCELADO",
        lines=[{"producto_id": product.id}],
        total="999.00",
        created_at=_dt(2026, 1, 5, 12, 0),
    )
    await create_order(
        owner_id,
        estado="ENTREGADO",
        lines=[{"producto_id": product.id}],
        total="30.00",
        created_at=_dt(2026, 2, 1, 12, 0),
    )

    weekly = await client.get(
        f"{METRICAS_BASE}/ventas",
        params={
            "desde": "2026-01-01",
            "hasta": "2026-01-31",
            "granularidad": "semana",
        },
        headers=auth_headers(admin_id, admin_email),
    )

    assert weekly.status_code == 200
    body = weekly.json()
    assert set(body) == {"granularidad", "desde", "hasta", "puntos"}
    assert body["granularidad"] == "semana"
    assert body["desde"] == "2026-01-01"
    assert body["hasta"] == "2026-01-31"
    assert body["puntos"] == [
        {"periodo": "2025-12-29", "monto_total": 100.0, "cantidad_pedidos": 1},
        {"periodo": "2026-01-05", "monto_total": 70.0, "cantidad_pedidos": 1},
    ]
    for point in body["puntos"]:
        assert set(point) == VENTA_PUNTO_FIELDS
        assert isinstance(point["monto_total"], float)

    daily = await client.get(
        f"{METRICAS_BASE}/ventas",
        headers=auth_headers(admin_id, admin_email),
    )

    assert daily.status_code == 200
    daily_body = daily.json()
    assert daily_body["granularidad"] == "dia"
    assert daily_body["desde"] is None
    assert daily_body["hasta"] is None
    assert daily_body["puntos"] == [
        {"periodo": "2026-01-01", "monto_total": 100.0, "cantidad_pedidos": 1},
        {"periodo": "2026-01-05", "monto_total": 70.0, "cantidad_pedidos": 1},
        {"periodo": "2026-02-01", "monto_total": 30.0, "cantidad_pedidos": 1},
    ]

    empty = await client.get(
        f"{METRICAS_BASE}/ventas",
        params={"desde": "2020-01-01", "hasta": "2020-01-31"},
        headers=auth_headers(admin_id, admin_email),
    )
    assert empty.status_code == 200
    assert empty.json()["puntos"] == []


@pytest.mark.asyncio
async def test_productos_top_returns_ranked_items_with_top_limit_and_default(client):
    await seed_catalogs()
    admin_id, admin_email = await _admin()
    owner_id = await seed_user(email="owner@example.com", created_at=_dt(2025, 1, 1))
    first = await create_product("Primero", precio="20.00")
    second = await create_product("Segundo", precio="30.00")
    third = await create_product("Tercero", precio="500.00")

    await create_order(
        owner_id,
        lines=[
            {"producto_id": first.id, "cantidad": 5},
            {"producto_id": second.id, "cantidad": 5},
            {"producto_id": third.id, "cantidad": 2},
        ],
        created_at=_dt(2026, 1, 10),
    )
    await create_order(
        owner_id,
        estado="CANCELADO",
        lines=[{"producto_id": third.id, "cantidad": 50}],
        created_at=_dt(2026, 1, 10),
    )

    limited = await client.get(
        f"{METRICAS_BASE}/productos-top",
        params={"top": 2, "desde": "2026-01-01", "hasta": "2026-01-31"},
        headers=auth_headers(admin_id, admin_email),
    )

    assert limited.status_code == 200
    body = limited.json()
    assert set(body) == {"top", "desde", "hasta", "items"}
    assert body["top"] == 2
    assert body["desde"] == "2026-01-01"
    assert body["hasta"] == "2026-01-31"
    assert body["items"] == [
        {
            "producto_id": second.id,
            "nombre": "Segundo",
            "cantidad_vendida": 5,
            "ingreso_total": 150.0,
        },
        {
            "producto_id": first.id,
            "nombre": "Primero",
            "cantidad_vendida": 5,
            "ingreso_total": 100.0,
        },
    ]
    for item in body["items"]:
        assert set(item) == PRODUCTO_TOP_FIELDS

    defaulted = await client.get(
        f"{METRICAS_BASE}/productos-top",
        headers=auth_headers(admin_id, admin_email),
    )
    assert defaulted.status_code == 200
    defaulted_body = defaulted.json()
    assert defaulted_body["top"] == 10
    assert defaulted_body["desde"] is None
    assert defaulted_body["hasta"] is None
    assert [item["producto_id"] for item in defaulted_body["items"]] == [
        second.id,
        first.id,
        third.id,
    ]
    assert defaulted_body["items"][2]["cantidad_vendida"] == 2

    empty = await client.get(
        f"{METRICAS_BASE}/productos-top",
        params={"desde": "2020-01-01", "hasta": "2020-01-31"},
        headers=auth_headers(admin_id, admin_email),
    )
    assert empty.status_code == 200
    assert empty.json()["items"] == []


@pytest.mark.asyncio
async def test_pedidos_por_estado_returns_ordered_distribution_and_zero_fills(client):
    await seed_catalogs()
    admin_id, admin_email = await _admin()
    owner_id = await seed_user(email="owner@example.com", created_at=_dt(2025, 1, 1))
    product = await create_product("Milanesa", precio="10.00")

    for estado, count, created_at in (
        ("PENDIENTE", 2, _dt(2026, 1, 10)),
        ("ENTREGADO", 1, _dt(2026, 1, 11)),
        ("CANCELADO", 4, _dt(2026, 1, 12)),
        ("EN_PREP", 1, _dt(2026, 2, 1)),
    ):
        for _ in range(count):
            await create_order(
                owner_id,
                estado=estado,
                lines=[{"producto_id": product.id}],
                created_at=created_at,
            )

    response = await client.get(
        f"{METRICAS_BASE}/pedidos-por-estado",
        params={"desde": "2026-01-01", "hasta": "2026-01-31"},
        headers=auth_headers(admin_id, admin_email),
    )

    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"desde", "hasta", "total", "items"}
    assert body["desde"] == "2026-01-01"
    assert body["hasta"] == "2026-01-31"
    assert [item["estado_codigo"] for item in body["items"]] == ESTADO_ORDER
    assert [item["cantidad"] for item in body["items"]] == [2, 0, 0, 0, 1]
    assert body["total"] == sum(item["cantidad"] for item in body["items"]) == 3
    for item in body["items"]:
        assert set(item) == ESTADO_ITEM_FIELDS

    unbounded = await client.get(
        f"{METRICAS_BASE}/pedidos-por-estado",
        headers=auth_headers(admin_id, admin_email),
    )
    assert unbounded.status_code == 200
    assert [item["cantidad"] for item in unbounded.json()["items"]] == [2, 0, 1, 0, 1]
    assert unbounded.json()["total"] == 4

    empty = await client.get(
        f"{METRICAS_BASE}/pedidos-por-estado",
        params={"desde": "2020-01-01", "hasta": "2020-01-31"},
        headers=auth_headers(admin_id, admin_email),
    )
    assert empty.status_code == 200
    assert empty.json()["items"] == [
        {"estado_codigo": codigo, "cantidad": 0} for codigo in ESTADO_ORDER
    ]
    assert empty.json()["total"] == 0


@pytest.mark.asyncio
@pytest.mark.parametrize("suffix", METRICAS_PATHS)
async def test_metricas_require_a_valid_token(client, suffix):
    anonymous = await client.get(f"{METRICAS_BASE}{suffix}")
    invalid = await client.get(
        f"{METRICAS_BASE}{suffix}",
        headers={"Authorization": "Bearer not-a-token"},
    )

    assert anonymous.status_code == 401
    assert anonymous.headers["content-type"].startswith("application/problem+json")
    assert anonymous.headers["www-authenticate"] == "Bearer"
    assert invalid.status_code == 401
    assert invalid.json()["status"] == 401


@pytest.mark.asyncio
@pytest.mark.parametrize("role", ["CLIENT", "STOCK", "PEDIDOS"])
@pytest.mark.parametrize("suffix", METRICAS_PATHS)
async def test_metricas_forbid_non_admin_roles(client, role, suffix):
    email = f"{role.lower()}@example.com"
    user_id = await seed_user(email=email, roles=(role,), created_at=_dt(2025, 1, 1))

    response = await client.get(
        f"{METRICAS_BASE}{suffix}",
        headers=auth_headers(user_id, email, roles=(role,)),
    )

    assert response.status_code == 403
    assert response.headers["content-type"].startswith("application/problem+json")
    body = response.json()
    assert body["status"] == 403
    assert "total_ventas" not in body
    assert "puntos" not in body
    assert "items" not in body


@pytest.mark.asyncio
@pytest.mark.parametrize("suffix", METRICAS_PATHS)
async def test_metricas_allow_admin(client, suffix):
    await seed_catalogs()
    admin_id, admin_email = await _admin()

    response = await client.get(
        f"{METRICAS_BASE}{suffix}",
        headers=auth_headers(admin_id, admin_email),
    )

    assert response.status_code == 200


@pytest.mark.asyncio
@pytest.mark.parametrize("suffix", METRICAS_PATHS)
async def test_metricas_reject_inverted_range_with_until_field_error(client, suffix):
    admin_id, admin_email = await _admin()

    response = await client.get(
        f"{METRICAS_BASE}{suffix}",
        params={"desde": "2026-02-01", "hasta": "2026-01-01"},
        headers=auth_headers(admin_id, admin_email),
    )

    assert response.status_code == 400
    assert response.headers["content-type"].startswith("application/problem+json")
    body = response.json()
    assert body["status"] == 400
    assert body["detail"] == "Invalid date range."
    assert body["errors"] == [
        {
            "field": "hasta",
            "message": "Start date must be on or before end date.",
        }
    ]
    assert "total_ventas" not in body
    assert "puntos" not in body
    assert "items" not in body


@pytest.mark.asyncio
@pytest.mark.parametrize("suffix", METRICAS_PATHS)
async def test_metricas_reject_malformed_dates_with_query_field_errors(client, suffix):
    admin_id, admin_email = await _admin()
    headers = auth_headers(admin_id, admin_email)

    invalid_start = await client.get(
        f"{METRICAS_BASE}{suffix}",
        params={"desde": "not-a-date"},
        headers=headers,
    )
    assert invalid_start.status_code == 400
    assert invalid_start.headers["content-type"].startswith("application/problem+json")
    assert "query.desde" in _error_fields(invalid_start.json())

    invalid_end = await client.get(
        f"{METRICAS_BASE}{suffix}",
        params={"hasta": "2026-02-30"},
        headers=headers,
    )
    assert invalid_end.status_code == 400
    assert "query.hasta" in _error_fields(invalid_end.json())


@pytest.mark.asyncio
async def test_ventas_rejects_invalid_granularity_with_field_error(client):
    admin_id, admin_email = await _admin()

    response = await client.get(
        f"{METRICAS_BASE}/ventas",
        params={"granularidad": "anio"},
        headers=auth_headers(admin_id, admin_email),
    )

    assert response.status_code == 400
    assert response.headers["content-type"].startswith("application/problem+json")
    body = response.json()
    assert body["status"] == 400
    assert "query.granularidad" in _error_fields(body)
    assert "puntos" not in body


@pytest.mark.asyncio
@pytest.mark.parametrize("top", ["0", "101", "abc", "10.5"])
async def test_productos_top_rejects_invalid_top_with_field_error(client, top):
    admin_id, admin_email = await _admin()

    response = await client.get(
        f"{METRICAS_BASE}/productos-top",
        params={"top": top},
        headers=auth_headers(admin_id, admin_email),
    )

    assert response.status_code == 400
    assert response.headers["content-type"].startswith("application/problem+json")
    body = response.json()
    assert body["status"] == 400
    assert "query.top" in _error_fields(body)
    assert "items" not in body


@pytest.mark.asyncio
@pytest.mark.parametrize("top", ["1", "100"])
async def test_productos_top_accepts_boundary_top_values(client, top):
    admin_id, admin_email = await _admin()

    response = await client.get(
        f"{METRICAS_BASE}/productos-top",
        params={"top": top},
        headers=auth_headers(admin_id, admin_email),
    )

    assert response.status_code == 200
    assert response.json()["top"] == int(top)


@pytest.mark.asyncio
async def test_metricas_resumen_accepts_date_max_without_overflow(client):
    await seed_catalogs()
    admin_id, admin_email = await _admin()

    response = await client.get(
        f"{METRICAS_BASE}/resumen",
        params={"hasta": "9999-12-31"},
        headers=auth_headers(admin_id, admin_email),
    )

    assert response.status_code == 200
    assert response.json()["hasta"] == "9999-12-31"
