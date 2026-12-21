from __future__ import annotations

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.pedidos.model import DetallePedido, HistorialEstadoPedido, Pedido
from app.shared.repositories.base import BaseRepository


class PedidoRepository(BaseRepository[Pedido]):
    def __init__(self, session: AsyncSession):
        super().__init__(session, Pedido)


class DetallePedidoRepository(BaseRepository[DetallePedido]):
    def __init__(self, session: AsyncSession):
        super().__init__(session, DetallePedido)


class HistorialEstadoPedidoRepository(BaseRepository[HistorialEstadoPedido]):
    """Append-only history: creation is the only mutation exposed."""

    def __init__(self, session: AsyncSession):
        super().__init__(session, HistorialEstadoPedido)
