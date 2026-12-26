from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.modules.pedidos.model import DetallePedido, EstadoPedido, Pedido
from app.modules.productos.model import Producto
from app.modules.usuarios.model import Usuario

ESTADO_CANCELADO = "CANCELADO"
ESTADO_PENDIENTE = "PENDIENTE"
CONFIRMED_SALES_STATES = ("CONFIRMADO", "EN_PREP", "EN_CAMINO", "ENTREGADO")

DATE_TRUNC_UNITS = {
    "dia": "day",
    "semana": "week",
    "mes": "month",
}


@dataclass(frozen=True)
class VentaAgregada:
    periodo: date
    monto_total: Decimal
    cantidad_pedidos: int


@dataclass(frozen=True)
class ProductoTopAgregado:
    producto_id: int
    nombre: str
    cantidad_vendida: int
    ingreso_total: Decimal


def _as_decimal(value: object) -> Decimal:
    if value is None:
        return Decimal("0.00")
    if isinstance(value, Decimal):
        return value
    return Decimal(str(value))


def _resolve_tz_name(tz_name: str | None = None) -> str:
    return tz_name or get_settings().BUSINESS_TIMEZONE


def _business_tz_range_conditions(
    column,
    desde: date | None,
    hasta: date | None,
    tz_name: str | None = None,
) -> list:
    tz = ZoneInfo(_resolve_tz_name(tz_name))
    conditions = []
    if desde is not None:
        start = datetime.combine(desde, time.min, tzinfo=tz)
        conditions.append(column >= start)
    if hasta is not None and hasta < date.max:
        end_exclusive = datetime.combine(hasta + timedelta(days=1), time.min, tzinfo=tz)
        conditions.append(column < end_exclusive)
    return conditions


class MetricasRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    def _confirmed_sales_conditions(
        self,
        desde: date | None,
        hasta: date | None,
        tz_name: str | None = None,
    ) -> list:
        return [
            Pedido.estado_codigo.in_(CONFIRMED_SALES_STATES),
            *_business_tz_range_conditions(Pedido.created_at, desde, hasta, tz_name),
        ]

    def _pending_conditions(
        self,
        desde: date | None,
        hasta: date | None,
        tz_name: str | None = None,
    ) -> list:
        return [
            Pedido.estado_codigo == ESTADO_PENDIENTE,
            *_business_tz_range_conditions(Pedido.created_at, desde, hasta, tz_name),
        ]

    def _non_cancelled_conditions(
        self,
        desde: date | None,
        hasta: date | None,
        tz_name: str | None = None,
    ) -> list:
        return [
            Pedido.estado_codigo != ESTADO_CANCELADO,
            *_business_tz_range_conditions(Pedido.created_at, desde, hasta, tz_name),
        ]

    async def resumen_ventas(
        self,
        *,
        desde: date | None = None,
        hasta: date | None = None,
        tz_name: str | None = None,
    ) -> tuple[Decimal, int]:
        stmt = select(
            func.coalesce(func.sum(Pedido.total), 0),
            func.count(Pedido.id),
        ).where(*self._confirmed_sales_conditions(desde, hasta, tz_name))
        row = (await self.session.execute(stmt)).one()
        return _as_decimal(row[0]), int(row[1])

    async def resumen_pendientes(
        self,
        *,
        desde: date | None = None,
        hasta: date | None = None,
        tz_name: str | None = None,
    ) -> tuple[Decimal, int]:
        stmt = select(
            func.coalesce(func.sum(Pedido.total), 0),
            func.count(Pedido.id),
        ).where(*self._pending_conditions(desde, hasta, tz_name))
        row = (await self.session.execute(stmt)).one()
        return _as_decimal(row[0]), int(row[1])

    async def contar_usuarios_registrados(
        self,
        *,
        desde: date | None = None,
        hasta: date | None = None,
        tz_name: str | None = None,
    ) -> int:
        conditions = [
            Usuario.deleted_at.is_(None),
            *_business_tz_range_conditions(Usuario.created_at, desde, hasta, tz_name),
        ]
        stmt = select(func.count(Usuario.id)).where(*conditions)
        return int((await self.session.execute(stmt)).scalar_one())

    async def ventas_por_granularidad(
        self,
        granularidad: str,
        *,
        desde: date | None = None,
        hasta: date | None = None,
        tz_name: str | None = None,
    ) -> list[VentaAgregada]:
        resolved_tz = _resolve_tz_name(tz_name)
        unit = DATE_TRUNC_UNITS[granularidad]
        bucket = func.date_trunc(unit, func.timezone(resolved_tz, Pedido.created_at))
        stmt = (
            select(
                bucket,
                func.sum(Pedido.total),
                func.count(Pedido.id),
            )
            .where(*self._confirmed_sales_conditions(desde, hasta, resolved_tz))
            .group_by(bucket)
            .order_by(bucket.asc())
        )
        rows = (await self.session.execute(stmt)).all()
        return [
            VentaAgregada(
                periodo=row[0].date(),
                monto_total=_as_decimal(row[1]),
                cantidad_pedidos=int(row[2]),
            )
            for row in rows
        ]

    async def productos_top(
        self,
        *,
        top: int = 10,
        desde: date | None = None,
        hasta: date | None = None,
        tz_name: str | None = None,
    ) -> list[ProductoTopAgregado]:
        cantidad_vendida = func.sum(DetallePedido.cantidad).label("cantidad_vendida")
        ingreso_total = func.sum(DetallePedido.precio_snapshot * DetallePedido.cantidad).label(
            "ingreso_total"
        )
        stmt = (
            select(
                DetallePedido.producto_id,
                Producto.nombre,
                cantidad_vendida,
                ingreso_total,
            )
            .join(Pedido, Pedido.id == DetallePedido.pedido_id)
            .join(Producto, Producto.id == DetallePedido.producto_id)
            .where(*self._confirmed_sales_conditions(desde, hasta, tz_name))
            .group_by(DetallePedido.producto_id, Producto.nombre)
            .order_by(
                cantidad_vendida.desc(),
                ingreso_total.desc(),
                DetallePedido.producto_id.asc(),
            )
            .limit(top)
        )
        rows = (await self.session.execute(stmt)).all()
        return [
            ProductoTopAgregado(
                producto_id=int(row[0]),
                nombre=row[1],
                cantidad_vendida=int(row[2]),
                ingreso_total=_as_decimal(row[3]),
            )
            for row in rows
        ]

    async def pedidos_por_estado(
        self,
        *,
        desde: date | None = None,
        hasta: date | None = None,
        tz_name: str | None = None,
    ) -> tuple[list[tuple[str, int]], int]:
        estados_stmt = (
            select(EstadoPedido.codigo)
            .where(EstadoPedido.codigo != ESTADO_CANCELADO)
            .order_by(EstadoPedido.orden.asc(), EstadoPedido.codigo.asc())
        )
        codigos = list((await self.session.execute(estados_stmt)).scalars().all())

        counts_stmt = (
            select(Pedido.estado_codigo, func.count(Pedido.id))
            .where(*self._non_cancelled_conditions(desde, hasta, tz_name))
            .group_by(Pedido.estado_codigo)
        )
        counts = {
            codigo: int(cantidad)
            for codigo, cantidad in (await self.session.execute(counts_stmt)).all()
        }

        items = [(codigo, counts.get(codigo, 0)) for codigo in codigos]
        total = sum(cantidad for _, cantidad in items)
        return items, total

    async def resumen_pedidos_agregado(
        self,
        *,
        desde: date | None = None,
        hasta: date | None = None,
        tz_name: str | None = None,
    ) -> tuple[Decimal, int, Decimal, int, list[tuple[str, int]]]:
        """Compute confirmed sales, pending totals, and per-state counts in one pedidos scan."""
        estados_stmt = (
            select(EstadoPedido.codigo)
            .where(EstadoPedido.codigo != ESTADO_CANCELADO)
            .order_by(EstadoPedido.orden.asc(), EstadoPedido.codigo.asc())
        )
        codigos = list((await self.session.execute(estados_stmt)).scalars().all())

        agg_stmt = (
            select(
                Pedido.estado_codigo,
                func.count(Pedido.id),
                func.coalesce(func.sum(Pedido.total), 0),
            )
            .where(*self._non_cancelled_conditions(desde, hasta, tz_name))
            .group_by(Pedido.estado_codigo)
        )
        rows = (await self.session.execute(agg_stmt)).all()
        counts: dict[str, int] = {}
        totals: dict[str, Decimal] = {}
        for codigo, cantidad, monto in rows:
            counts[codigo] = int(cantidad)
            totals[codigo] = _as_decimal(monto)

        total_ventas = sum(
            (totals.get(state, Decimal("0.00")) for state in CONFIRMED_SALES_STATES),
            Decimal("0.00"),
        )
        cantidad_pedidos = sum(counts.get(state, 0) for state in CONFIRMED_SALES_STATES)
        pendientes_monto = totals.get(ESTADO_PENDIENTE, Decimal("0.00"))
        pendientes_cantidad = counts.get(ESTADO_PENDIENTE, 0)
        distribucion = [(codigo, counts.get(codigo, 0)) for codigo in codigos]
        return (
            total_ventas,
            cantidad_pedidos,
            pendientes_monto,
            pendientes_cantidad,
            distribucion,
        )
