from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.ingredientes.model import Ingrediente
from app.modules.productos.model import Producto, ProductoIngrediente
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

    async def get_deleted_map_by_ids(
        self,
        ingrediente_ids: Sequence[int],
    ) -> dict[int, datetime | None]:
        ids = sorted({int(ingrediente_id) for ingrediente_id in ingrediente_ids})
        if not ids:
            return {}
        result = await self.session.execute(
            select(Ingrediente.id, Ingrediente.deleted_at).where(Ingrediente.id.in_(ids))
        )
        return {int(row[0]): row[1] for row in result.all()}

    async def get_names_by_ids(self, ingrediente_ids: Sequence[int]) -> dict[int, str]:
        """Resolve ingredient names including soft-deleted rows (IDs are snapshotted, names are not)."""
        ids = sorted({int(ingrediente_id) for ingrediente_id in ingrediente_ids})
        if not ids:
            return {}
        result = await self.session.execute(
            select(Ingrediente.id, Ingrediente.nombre).where(Ingrediente.id.in_(ids))
        )
        return {int(row[0]): row[1] for row in result.all()}

    async def has_active_associated_products(self, ingrediente_id: int) -> bool:
        """Return whether non-deleted products are associated with the ingredient.

        Soft-deleted products do not block ingredient deletion; unavailable products do.
        """
        stmt = (
            select(ProductoIngrediente.producto_id)
            .join(Producto, Producto.id == ProductoIngrediente.producto_id)
            .where(
                ProductoIngrediente.ingrediente_id == ingrediente_id,
                Producto.deleted_at.is_(None),
            )
            .limit(1)
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none() is not None

