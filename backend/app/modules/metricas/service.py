from __future__ import annotations

from datetime import date

from app.core.uow import UnitOfWork
from app.modules.metricas.repository import ProductoTopAgregado
from app.modules.metricas.schemas import (
    MetricEstadoItem,
    MetricGranularidad,
    MetricPedidosPorEstadoResponse,
    MetricProductoTop,
    MetricProductosTopResponse,
    MetricResumen,
    MetricVentaPunto,
    MetricVentasResponse,
)
from app.shared.errors import InputValidationError

RESUMEN_TOP_PRODUCTS = 5


def _validar_rango(desde: date | None, hasta: date | None) -> None:
    if desde is not None and hasta is not None and desde > hasta:
        raise InputValidationError(
            "Invalid date range.",
            errors=[{"field": "hasta", "message": "Start date must be on or before end date."}],
        )


def _estado_items(items: list[tuple[str, int]]) -> list[MetricEstadoItem]:
    return [
        MetricEstadoItem(estado_codigo=codigo, cantidad=cantidad)
        for codigo, cantidad in items
    ]


def _producto_items(items: list[ProductoTopAgregado]) -> list[MetricProductoTop]:
    return [
        MetricProductoTop(
            producto_id=item.producto_id,
            nombre=item.nombre,
            cantidad_vendida=item.cantidad_vendida,
            ingreso_total=item.ingreso_total,
        )
        for item in items
    ]


async def obtener_resumen(
    uow: UnitOfWork,
    *,
    desde: date | None = None,
    hasta: date | None = None,
) -> MetricResumen:
    _validar_rango(desde, hasta)
    total_ventas, cantidad_pedidos = await uow.metricas.resumen_ventas(
        desde=desde, hasta=hasta
    )
    pendientes_monto, pendientes_cantidad = await uow.metricas.resumen_pendientes(
        desde=desde, hasta=hasta
    )
    usuarios_registrados = await uow.metricas.contar_usuarios_registrados(
        desde=desde, hasta=hasta
    )
    distribucion, _ = await uow.metricas.pedidos_por_estado(desde=desde, hasta=hasta)
    productos = await uow.metricas.productos_top(
        top=RESUMEN_TOP_PRODUCTS, desde=desde, hasta=hasta
    )
    return MetricResumen(
        desde=desde,
        hasta=hasta,
        total_ventas=total_ventas,
        cantidad_pedidos=cantidad_pedidos,
        pendientes_cantidad=pendientes_cantidad,
        pendientes_monto=pendientes_monto,
        usuarios_registrados=usuarios_registrados,
        pedidos_por_estado=_estado_items(distribucion),
        productos_top=_producto_items(productos),
    )


async def obtener_evolucion_ventas(
    uow: UnitOfWork,
    *,
    granularidad: MetricGranularidad = "dia",
    desde: date | None = None,
    hasta: date | None = None,
) -> MetricVentasResponse:
    _validar_rango(desde, hasta)
    agregados = await uow.metricas.ventas_por_granularidad(
        granularidad, desde=desde, hasta=hasta
    )
    return MetricVentasResponse(
        granularidad=granularidad,
        desde=desde,
        hasta=hasta,
        puntos=[
            MetricVentaPunto(
                periodo=item.periodo,
                monto_total=item.monto_total,
                cantidad_pedidos=item.cantidad_pedidos,
            )
            for item in agregados
        ],
    )


async def obtener_productos_top(
    uow: UnitOfWork,
    *,
    top: int = 10,
    desde: date | None = None,
    hasta: date | None = None,
) -> MetricProductosTopResponse:
    _validar_rango(desde, hasta)
    productos = await uow.metricas.productos_top(top=top, desde=desde, hasta=hasta)
    return MetricProductosTopResponse(
        top=top,
        desde=desde,
        hasta=hasta,
        items=_producto_items(productos),
    )


async def obtener_pedidos_por_estado(
    uow: UnitOfWork,
    *,
    desde: date | None = None,
    hasta: date | None = None,
) -> MetricPedidosPorEstadoResponse:
    _validar_rango(desde, hasta)
    distribucion, total = await uow.metricas.pedidos_por_estado(
        desde=desde, hasta=hasta
    )
    return MetricPedidosPorEstadoResponse(
        desde=desde,
        hasta=hasta,
        total=total,
        items=_estado_items(distribucion),
    )
