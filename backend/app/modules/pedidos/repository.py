from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone
from typing import Any

from sqlalchemy import false, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.pedidos.model import DetallePedido, HistorialEstadoPedido, Pedido
from app.modules.usuarios.model import Usuario
from app.shared.repositories.base import BaseRepository


def _escape_like_term(term: str) -> str:
    """Escape LIKE wildcard characters so the search term is matched literally."""
    return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


@dataclass
class PedidoListResult:
    items: list[dict[str, Any]]
    total: int
    skip: int
    limit: int


class PedidoRepository(BaseRepository[Pedido]):
    def __init__(self, session: AsyncSession):
        super().__init__(session, Pedido)

    async def get_by_id_for_update(self, pedido_id: int) -> Pedido | None:
        """Lock the order row for the current transaction; serializes concurrent transitions."""
        stmt = select(Pedido).where(Pedido.id == pedido_id).with_for_update()
        result = await self.session.execute(stmt)
        return result.scalars().first()

    def _list_filters(
        self,
        *,
        usuario_id: int | None,
        estado: str | None,
        desde: date | None,
        hasta: date | None,
        busqueda: str | None,
    ) -> list:
        filters: list = []
        if usuario_id is not None:
            filters.append(Pedido.usuario_id == usuario_id)
        if estado:
            filters.append(Pedido.estado_codigo == estado)
        if desde is not None:
            start = datetime.combine(desde, time.min, tzinfo=timezone.utc)
            filters.append(Pedido.created_at >= start)
        if hasta is not None and hasta < date.max:
            end = datetime.combine(hasta + timedelta(days=1), time.min, tzinfo=timezone.utc)
            filters.append(Pedido.created_at < end)
        if busqueda:
            if re.fullmatch(r"\d+", busqueda):
                order_id = int(busqueda)
                if 0 < order_id <= 2**63 - 1:
                    filters.append(Pedido.id == order_id)
                else:
                    filters.append(false())
            else:
                escaped = _escape_like_term(busqueda)
                pattern = f"%{escaped}%"
                filters.append(
                    or_(
                        Usuario.nombre.ilike(pattern, escape="\\"),
                        Usuario.apellido.ilike(pattern, escape="\\"),
                        func.concat(Usuario.nombre, " ", Usuario.apellido).ilike(pattern, escape="\\"),
                    )
                )
        return filters

    async def list_visible(
        self,
        *,
        usuario_id: int | None = None,
        estado: str | None = None,
        desde: date | None = None,
        hasta: date | None = None,
        busqueda: str | None = None,
        skip: int = 0,
        limit: int = 20,
    ) -> PedidoListResult:
        """List orders in the caller's scope, newest first, with a filtered total."""
        filters = self._list_filters(
            usuario_id=usuario_id,
            estado=estado,
            desde=desde,
            hasta=hasta,
            busqueda=busqueda,
        )

        cantidad_items = (
            select(func.coalesce(func.sum(DetallePedido.cantidad), 0))
            .where(DetallePedido.pedido_id == Pedido.id)
            .correlate(Pedido)
            .scalar_subquery()
        )

        count_stmt = (
            select(func.count())
            .select_from(Pedido)
            .join(Usuario, Pedido.usuario_id == Usuario.id)
            .where(*filters)
        )
        total = int((await self.session.execute(count_stmt)).scalar_one())

        stmt = (
            select(
                Pedido.id,
                Pedido.estado_codigo,
                Pedido.total,
                Pedido.created_at,
                cantidad_items.label("cantidad_items"),
                Usuario.nombre,
                Usuario.apellido,
                Usuario.email,
            )
            .join(Usuario, Pedido.usuario_id == Usuario.id)
            .where(*filters)
            .order_by(Pedido.created_at.desc(), Pedido.id.desc())
            .offset(skip)
            .limit(limit)
        )
        rows = (await self.session.execute(stmt)).all()

        items: list[dict[str, Any]] = []
        for row in rows:
            nombre_completo = f"{row.nombre or ''} {row.apellido or ''}".strip()
            items.append(
                {
                    "id": row.id,
                    "estado_codigo": row.estado_codigo,
                    "total": row.total,
                    "created_at": row.created_at,
                    "cantidad_items": int(row.cantidad_items or 0),
                    "cliente_nombre": nombre_completo or row.email,
                }
            )
        return PedidoListResult(items=items, total=total, skip=skip, limit=limit)


class DetallePedidoRepository(BaseRepository[DetallePedido]):
    def __init__(self, session: AsyncSession):
        super().__init__(session, DetallePedido)

    async def list_by_pedido(self, pedido_id: int) -> list[DetallePedido]:
        stmt = select(DetallePedido).where(DetallePedido.pedido_id == pedido_id).order_by(DetallePedido.id)
        result = await self.session.execute(stmt)
        return list(result.scalars().all())


class HistorialEstadoPedidoRepository(BaseRepository[HistorialEstadoPedido]):
    """Append-only history: creation is the only mutation exposed."""

    def __init__(self, session: AsyncSession):
        super().__init__(session, HistorialEstadoPedido)

    async def list_by_pedido(self, pedido_id: int) -> list[HistorialEstadoPedido]:
        stmt = (
            select(HistorialEstadoPedido)
            .where(HistorialEstadoPedido.pedido_id == pedido_id)
            .order_by(HistorialEstadoPedido.created_at.asc(), HistorialEstadoPedido.id.asc())
        )
        result = await self.session.execute(stmt)
        return list(result.scalars().all())
