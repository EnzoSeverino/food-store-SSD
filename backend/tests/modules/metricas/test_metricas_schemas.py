from __future__ import annotations

from datetime import date
from decimal import Decimal

import pytest
from pydantic import ValidationError

from app.modules.metricas.schemas import (
    MetricEstadoItem,
    MetricPedidosPorEstadoResponse,
    MetricProductosTopResponse,
    MetricProductoTop,
    MetricResumen,
    MetricVentaPunto,
    MetricVentasResponse,
)


def _producto_top(**overrides) -> dict:
    payload = {
        "producto_id": 7,
        "nombre": "Milanesa",
        "cantidad_vendida": 3,
        "ingreso_total": Decimal("123.456"),
    }
    payload.update(overrides)
    return payload


def _estado(**overrides) -> dict:
    payload = {"estado_codigo": "PENDIENTE", "cantidad": 2}
    payload.update(overrides)
    return payload


def test_producto_top_rounds_and_serializes_money_to_float():
    model = MetricProductoTop(**_producto_top(ingreso_total=Decimal("123.456")))

    dumped = model.model_dump(mode="json")

    assert dumped["ingreso_total"] == 123.46
    assert isinstance(dumped["ingreso_total"], float)


@pytest.mark.parametrize(
    "raw, expected",
    [
        (Decimal("10.005"), 10.01),
        (Decimal("10.004"), 10.0),
        (Decimal("0"), 0.0),
        (Decimal("999.999"), 1000.0),
    ],
)
def test_money_fields_use_two_decimal_half_up_rounding(raw, expected):
    assert MetricProductoTop(**_producto_top(ingreso_total=raw)).model_dump(mode="json")[
        "ingreso_total"
    ] == expected
    assert MetricVentaPunto(
        periodo=date(2026, 12, 21), monto_total=raw, cantidad_pedidos=1
    ).model_dump(mode="json")["monto_total"] == expected
    assert MetricResumen(
        desde=None,
        hasta=None,
        total_ventas=raw,
        cantidad_pedidos=1,
        usuarios_registrados=1,
        pedidos_por_estado=[],
        productos_top=[],
    ).model_dump(mode="json")["total_ventas"] == expected


def test_dates_serialize_as_iso_calendar_dates():
    punto = MetricVentaPunto(
        periodo=date(2026, 1, 5), monto_total=Decimal("50.00"), cantidad_pedidos=2
    )
    resumen = MetricResumen(
        desde=date(2026, 1, 1),
        hasta=date(2026, 1, 31),
        total_ventas=Decimal("50.00"),
        cantidad_pedidos=2,
        usuarios_registrados=0,
        pedidos_por_estado=[],
        productos_top=[],
    )

    assert punto.model_dump(mode="json")["periodo"] == "2026-01-05"
    assert resumen.model_dump(mode="json")["desde"] == "2026-01-01"
    assert resumen.model_dump(mode="json")["hasta"] == "2026-01-31"


def test_nullable_date_range_bounds_serialize_to_null():
    resumen = MetricResumen(
        desde=None,
        hasta=None,
        total_ventas=Decimal("0"),
        cantidad_pedidos=0,
        usuarios_registrados=0,
        pedidos_por_estado=[],
        productos_top=[],
    )
    ventas = MetricVentasResponse(granularidad="dia", desde=None, hasta=None, puntos=[])
    ranking = MetricProductosTopResponse(top=10, desde=None, hasta=None, items=[])
    distribucion = MetricPedidosPorEstadoResponse(desde=None, hasta=None, total=0, items=[])

    assert resumen.model_dump(mode="json")["desde"] is None
    assert resumen.model_dump(mode="json")["hasta"] is None
    assert ventas.model_dump(mode="json") == {
        "granularidad": "dia",
        "desde": None,
        "hasta": None,
        "puntos": [],
    }
    assert ranking.model_dump(mode="json") == {
        "top": 10,
        "desde": None,
        "hasta": None,
        "items": [],
    }
    assert distribucion.model_dump(mode="json") == {
        "desde": None,
        "hasta": None,
        "total": 0,
        "items": [],
    }


def test_resumen_shape_and_nested_models():
    model = MetricResumen(
        desde=date(2026, 12, 1),
        hasta=date(2026, 12, 31),
        total_ventas=Decimal("150.5"),
        cantidad_pedidos=2,
        usuarios_registrados=4,
        pedidos_por_estado=[MetricEstadoItem(**_estado())],
        productos_top=[MetricProductoTop(**_producto_top())],
    )

    dumped = model.model_dump(mode="json")

    assert set(dumped) == {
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
    assert dumped["pendientes_cantidad"] == 0
    assert dumped["pendientes_monto"] == 0.0
    assert dumped["total_ventas"] == 150.5
    assert dumped["pedidos_por_estado"] == [{"estado_codigo": "PENDIENTE", "cantidad": 2}]
    assert dumped["productos_top"] == [
        {
            "producto_id": 7,
            "nombre": "Milanesa",
            "cantidad_vendida": 3,
            "ingreso_total": 123.46,
        }
    ]


def test_ventas_response_shape_and_granularity_validation():
    response = MetricVentasResponse(
        granularidad="semana",
        desde=date(2026, 12, 1),
        hasta=date(2026, 12, 31),
        puntos=[
            MetricVentaPunto(
                periodo=date(2026, 12, 7),
                monto_total=Decimal("300.00"),
                cantidad_pedidos=3,
            )
        ],
    )

    dumped = response.model_dump(mode="json")

    assert dumped == {
        "granularidad": "semana",
        "desde": "2026-12-01",
        "hasta": "2026-12-31",
        "puntos": [
            {"periodo": "2026-12-07", "monto_total": 300.0, "cantidad_pedidos": 3}
        ],
    }

    with pytest.raises(ValidationError):
        MetricVentasResponse(granularidad="anio", desde=None, hasta=None, puntos=[])


def test_ranking_and_distribution_response_shapes():
    ranking = MetricProductosTopResponse(
        top=2,
        desde=date(2026, 12, 1),
        hasta=date(2026, 12, 31),
        items=[MetricProductoTop(**_producto_top())],
    ).model_dump(mode="json")
    distribucion = MetricPedidosPorEstadoResponse(
        desde=date(2026, 12, 1),
        hasta=date(2026, 12, 31),
        total=5,
        items=[
            MetricEstadoItem(**_estado(estado_codigo="PENDIENTE", cantidad=2)),
            MetricEstadoItem(**_estado(estado_codigo="ENTREGADO", cantidad=3)),
        ],
    ).model_dump(mode="json")

    assert set(ranking) == {"top", "desde", "hasta", "items"}
    assert ranking["items"][0]["ingreso_total"] == 123.46
    assert set(distribucion) == {"desde", "hasta", "total", "items"}
    assert distribucion["total"] == 5
    assert distribucion["items"] == [
        {"estado_codigo": "PENDIENTE", "cantidad": 2},
        {"estado_codigo": "ENTREGADO", "cantidad": 3},
    ]


def test_schemas_forbid_extra_fields():
    with pytest.raises(ValidationError):
        MetricEstadoItem(estado_codigo="PENDIENTE", cantidad=1, extra="nope")
    with pytest.raises(ValidationError):
        MetricProductoTop(**_producto_top(desconocido=1))
    with pytest.raises(ValidationError):
        MetricProductosTopResponse(top=10, desde=None, hasta=None, items=[], extra=True)
