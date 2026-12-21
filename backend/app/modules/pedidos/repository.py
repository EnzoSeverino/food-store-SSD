from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.pedidos.model import DetallePedido, HistorialEstadoPedido, Pedido
from app.shared.repositories.base import BaseRepository


class PedidoRepository(BaseRepository[Pedido]):
    def __init__(self, session: AsyncSession):
        super().__init__(session, Pedido)

    async def get_by_id_for_update(self, pedido_id: int) -> Pedido | None:
        """Lock the order row for the current transaction; serializes concurrent transitions."""
        stmt = select(Pedido).where(Pedido.id == pedido_id).with_for_update()
        result = await self.session.execute(stmt)
        return result.scalars().first()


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
