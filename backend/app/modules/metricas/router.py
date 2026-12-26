from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, Query

from app.core.uow import UnitOfWork
from app.modules.metricas.schemas import (
    MetricGranularidad,
    MetricPedidosPorEstadoResponse,
    MetricProductosTopResponse,
    MetricResumen,
    MetricVentasResponse,
)
from app.modules.metricas.service import (
    obtener_evolucion_ventas,
    obtener_pedidos_por_estado,
    obtener_productos_top,
    obtener_resumen,
)
from app.shared.dependencies import require_role

router = APIRouter(prefix="/admin/metricas", tags=["metricas"])

ADMIN_ROLES = ["ADMIN"]


@router.get(
    "/resumen",
    response_model=MetricResumen,
    dependencies=[Depends(require_role(ADMIN_ROLES))],
)
async def get_resumen(
    desde: date | None = Query(default=None),
    hasta: date | None = Query(default=None),
) -> MetricResumen:
    async with UnitOfWork(readonly=True) as uow:
        return await obtener_resumen(uow, desde=desde, hasta=hasta)


@router.get(
    "/ventas",
    response_model=MetricVentasResponse,
    dependencies=[Depends(require_role(ADMIN_ROLES))],
)
async def get_ventas(
    granularidad: MetricGranularidad = Query(default="dia"),
    desde: date | None = Query(default=None),
    hasta: date | None = Query(default=None),
) -> MetricVentasResponse:
    async with UnitOfWork(readonly=True) as uow:
        return await obtener_evolucion_ventas(
            uow, granularidad=granularidad, desde=desde, hasta=hasta
        )


@router.get(
    "/productos-top",
    response_model=MetricProductosTopResponse,
    dependencies=[Depends(require_role(ADMIN_ROLES))],
)
async def get_productos_top(
    top: int = Query(10, ge=1, le=100),
    desde: date | None = Query(default=None),
    hasta: date | None = Query(default=None),
) -> MetricProductosTopResponse:
    async with UnitOfWork(readonly=True) as uow:
        return await obtener_productos_top(uow, top=top, desde=desde, hasta=hasta)


@router.get(
    "/pedidos-por-estado",
    response_model=MetricPedidosPorEstadoResponse,
    dependencies=[Depends(require_role(ADMIN_ROLES))],
)
async def get_pedidos_por_estado(
    desde: date | None = Query(default=None),
    hasta: date | None = Query(default=None),
) -> MetricPedidosPorEstadoResponse:
    async with UnitOfWork(readonly=True) as uow:
        return await obtener_pedidos_por_estado(uow, desde=desde, hasta=hasta)
