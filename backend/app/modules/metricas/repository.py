from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.pedidos.model import DetallePedido, EstadoPedido, Pedido
from app.modules.productos.model import Producto
from app.modules.usuarios.model import Usuario

ESTADO_CANCELADO = "CANCELADO"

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


def _utc_range_conditions(
    column,
    desde: date | None,
    hasta: date | None,
) -> list:
    conditions = []
    if desde is not None:
        start = datetime.combine(desde, time.min, tzinfo=timezone.utc)
        conditions.append(column >= start)
    if hasta is not None and hasta < date.max:
        end_exclusive = datetime.combine(hasta + timedelta(days=1), time.min, tzinfo=timezone.utc)
        conditions.append(column < end_exclusive)
    return conditions


class MetricasRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    def _sales_conditions(self, desde: date | None, hasta: date | None) -> list:
        return [
            Pedido.estado_codigo != ESTADO_CANCELADO,
            *_utc_range_conditions(Pedido.created_at, desde, hasta),
        ]

    async def resumen_ventas(
        self,
        *,
        desde: date | None = None,
        hasta: date | None = None,
    ) -> tuple[Decimal, int]:
        stmt = select(
            func.coalesce(func.sum(Pedido.total), 0),
            func.count(Pedido.id),
        ).where(*self._sales_conditions(desde, hasta))
        row = (await self.session.execute(stmt)).one()
        return _as_decimal(row[0]), int(row[1])

    async def contar_usuarios_registrados(
        self,
        *,
        desde: date | None = None,
        hasta: date | None = None,
    ) -> int:
        conditions = [
            Usuario.deleted_at.is_(None),
            *_utc_range_conditions(Usuario.created_at, desde, hasta),
        ]
        stmt = select(func.count(Usuario.id)).where(*conditions)
        return int((await self.session.execute(stmt)).scalar_one())

    async def ventas_por_granularidad(
        self,
        granularidad: str,
        *,
        desde: date | None = None,
        hasta: date | None = None,
    ) -> list[VentaAgregada]:
        unit = DATE_TRUNC_UNITS[granularidad]
        bucket = func.date_trunc(unit, func.timezone("UTC", Pedido.created_at))
        stmt = (
            select(
                bucket,
                func.sum(Pedido.total),
                func.count(Pedido.id),
            )
            .where(*self._sales_conditions(desde, hasta))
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
            .where(*self._sales_conditions(desde, hasta))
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
    ) -> tuple[list[tuple[str, int]], int]:
        estados_stmt = (
            select(EstadoPedido.codigo)
            .where(EstadoPedido.codigo != ESTADO_CANCELADO)
            .order_by(EstadoPedido.orden.asc(), EstadoPedido.codigo.asc())
        )
        codigos = list((await self.session.execute(estados_stmt)).scalars().all())

        counts_stmt = (
            select(Pedido.estado_codigo, func.count(Pedido.id))
            .where(*self._sales_conditions(desde, hasta))
            .group_by(Pedido.estado_codigo)
        )
        counts = {
            codigo: int(cantidad)
            for codigo, cantidad in (await self.session.execute(counts_stmt)).all()
        }

        items = [(codigo, counts.get(codigo, 0)) for codigo in codigos]
        total = sum(cantidad for _, cantidad in items)
        return items, total
