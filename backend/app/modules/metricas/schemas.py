from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Literal

from pydantic import field_serializer

from app.modules.pedidos.schemas import serialize_money
from app.shared.schemas import BaseSchema

MetricGranularidad = Literal["dia", "semana", "mes"]


class MetricEstadoItem(BaseSchema):
    estado_codigo: str
    cantidad: int


class MetricProductoTop(BaseSchema):
    producto_id: int
    nombre: str
    cantidad_vendida: int
    ingreso_total: Decimal

    @field_serializer("ingreso_total")
    def serialize_ingreso_total(self, value: Decimal) -> float:
        return serialize_money(value)


class MetricResumen(BaseSchema):
    desde: date | None
    hasta: date | None
    total_ventas: Decimal
    cantidad_pedidos: int
    pendientes_cantidad: int = 0
    pendientes_monto: Decimal = Decimal("0.00")
    usuarios_registrados: int
    pedidos_por_estado: list[MetricEstadoItem]
    productos_top: list[MetricProductoTop]

    @field_serializer("total_ventas", "pendientes_monto")
    def serialize_total_ventas(self, value: Decimal) -> float:
        return serialize_money(value)


class MetricVentaPunto(BaseSchema):
    periodo: date
    monto_total: Decimal
    cantidad_pedidos: int

    @field_serializer("monto_total")
    def serialize_monto_total(self, value: Decimal) -> float:
        return serialize_money(value)


class MetricVentasResponse(BaseSchema):
    granularidad: MetricGranularidad
    desde: date | None
    hasta: date | None
    puntos: list[MetricVentaPunto]


class MetricProductosTopResponse(BaseSchema):
    top: int
    desde: date | None
    hasta: date | None
    items: list[MetricProductoTop]


class MetricPedidosPorEstadoResponse(BaseSchema):
    desde: date | None
    hasta: date | None
    total: int
    items: list[MetricEstadoItem]
