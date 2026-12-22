from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.pagos.model import ACTIVE_MP_STATUSES, Pago
from app.shared.repositories.base import BaseRepository


class PagoRepository(BaseRepository[Pago]):
    def __init__(self, session: AsyncSession):
        super().__init__(session, Pago)

    async def list_by_pedido(self, pedido_id: int) -> list[Pago]:
        stmt = (
            select(Pago)
            .where(Pago.pedido_id == pedido_id)
            .order_by(Pago.created_at.asc(), Pago.id.asc())
        )
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def get_latest_by_pedido(self, pedido_id: int) -> Pago | None:
        stmt = (
            select(Pago)
            .where(Pago.pedido_id == pedido_id)
            .order_by(Pago.created_at.desc(), Pago.id.desc())
            .limit(1)
        )
        result = await self.session.execute(stmt)
        return result.scalars().first()

    async def get_by_mp_payment_id(self, mp_payment_id: str) -> Pago | None:
        stmt = select(Pago).where(Pago.mp_payment_id == mp_payment_id)
        result = await self.session.execute(stmt)
        return result.scalars().first()

    async def get_by_mp_payment_id_for_update(self, mp_payment_id: str) -> Pago | None:
        stmt = select(Pago).where(Pago.mp_payment_id == mp_payment_id).with_for_update()
        result = await self.session.execute(stmt)
        return result.scalars().first()

    async def get_for_update(self, pago_id: int) -> Pago | None:
        stmt = select(Pago).where(Pago.id == pago_id).with_for_update()
        result = await self.session.execute(stmt)
        return result.scalars().first()

    async def get_active_for_pedido(self, pedido_id: int, *, for_update: bool = False) -> Pago | None:
        stmt = (
            select(Pago)
            .where(Pago.pedido_id == pedido_id, Pago.mp_status.in_(ACTIVE_MP_STATUSES))
            .order_by(Pago.created_at.desc(), Pago.id.desc())
            .limit(1)
        )
        if for_update:
            stmt = stmt.with_for_update()
        result = await self.session.execute(stmt)
        return result.scalars().first()
