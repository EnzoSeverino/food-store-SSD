from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.ingredientes.model import Ingrediente
from app.shared.repositories.base import BaseRepository


class IngredienteRepository(BaseRepository[Ingrediente]):
    def __init__(self, session: AsyncSession):
        super().__init__(session, Ingrediente)

    async def get_by_id_active(self, ingrediente_id: int) -> Ingrediente | None:
        return await self.get_by_id(ingrediente_id, incluir_eliminados=False)

    async def list_active(
        self,
        *,
        skip: int = 0,
        limit: int = 20,
        es_alergeno: bool | None = None,
    ):
        filters = []
        if es_alergeno is not None:
            filters.append(Ingrediente.es_alergeno == es_alergeno)
        stmt = self._base_select(incluir_eliminados=False)
        for condition in filters:
            stmt = stmt.where(condition)
        total = await self.count(incluir_eliminados=False, filters=filters)
        stmt = stmt.order_by(Ingrediente.nombre.asc(), Ingrediente.id.asc()).offset(skip).limit(limit)
        result = await self.session.execute(stmt)
        items = list(result.scalars().all())
        from app.shared.pagination import Page
        return Page[Ingrediente](items=items, total=total, skip=skip, limit=limit)

    async def list_active_allergens(self) -> list[Ingrediente]:
        """Active allergen ingredients ordered deterministically for public catalog filters."""
        stmt = (
            select(Ingrediente)
            .where(Ingrediente.deleted_at.is_(None), Ingrediente.es_alergeno.is_(True))
            .order_by(Ingrediente.nombre.asc(), Ingrediente.id.asc())
        )
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def get_active_name_conflict(
        self,
        *,
        nombre: str,
        exclude_id: int | None = None,
    ) -> Ingrediente | None:
        stmt = select(Ingrediente).where(
            Ingrediente.deleted_at.is_(None),
            func.lower(Ingrediente.nombre) == nombre.lower(),
        )
        if exclude_id is not None:
            stmt = stmt.where(Ingrediente.id != exclude_id)
        result = await self.session.execute(stmt.limit(1))
        return result.scalars().first()

