from __future__ import annotations

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.direcciones.model import DireccionEntrega
from app.modules.usuarios.model import Usuario
from app.shared.repositories.base import BaseRepository


class DireccionRepository(BaseRepository[DireccionEntrega]):
    def __init__(self, session: AsyncSession):
        super().__init__(session, DireccionEntrega)

    async def lock_user_addresses(self, usuario_id: int) -> None:
        """Serialize address mutations for a user via row lock on the owning user."""
        await self.session.execute(
            select(Usuario.id).where(Usuario.id == usuario_id).with_for_update()
        )

    async def list_for_user(self, usuario_id: int) -> list[DireccionEntrega]:
        stmt = (
            select(DireccionEntrega)
            .where(DireccionEntrega.usuario_id == usuario_id)
            .order_by(
                DireccionEntrega.es_principal.desc(),
                DireccionEntrega.updated_at.desc(),
                DireccionEntrega.id.desc(),
            )
        )
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def get_for_user(self, direccion_id: int, usuario_id: int) -> DireccionEntrega | None:
        stmt = select(DireccionEntrega).where(
            DireccionEntrega.id == direccion_id,
            DireccionEntrega.usuario_id == usuario_id,
        )
        result = await self.session.execute(stmt)
        return result.scalars().first()

    async def has_any_for_user(self, usuario_id: int) -> bool:
        stmt = select(DireccionEntrega.id).where(DireccionEntrega.usuario_id == usuario_id).limit(1)
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none() is not None

    async def clear_principal_for_user(self, usuario_id: int, *, exclude_id: int | None = None) -> None:
        stmt = (
            update(DireccionEntrega)
            .where(DireccionEntrega.usuario_id == usuario_id, DireccionEntrega.es_principal.is_(True))
            .values(es_principal=False, updated_at=func.now())
        )
        if exclude_id is not None:
            stmt = stmt.where(DireccionEntrega.id != exclude_id)
        await self.session.execute(stmt)

    async def set_principal_flag(
        self,
        address: DireccionEntrega,
        *,
        is_principal: bool,
        refresh: bool = False,
    ) -> DireccionEntrega:
        address.es_principal = is_principal
        self.session.add(address)
        await self.session.flush()
        if refresh:
            await self.session.refresh(address)
        return address

    async def get_replacement_default(self, usuario_id: int, *, exclude_id: int) -> DireccionEntrega | None:
        stmt = (
            select(DireccionEntrega)
            .where(DireccionEntrega.usuario_id == usuario_id, DireccionEntrega.id != exclude_id)
            .order_by(DireccionEntrega.updated_at.desc(), DireccionEntrega.id.desc())
            .limit(1)
        )
        result = await self.session.execute(stmt)
        return result.scalars().first()
