from __future__ import annotations

from collections.abc import Sequence

from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.categorias.model import Categoria
from app.modules.productos.model import Producto, ProductoCategoria
from app.shared.repositories.base import BaseRepository

_CATEGORY_HIERARCHY_LOCK_KEY = 4_815_162_343


class CategoriaRepository(BaseRepository[Categoria]):
    def __init__(self, session: AsyncSession):
        super().__init__(session, Categoria)

    async def lock_hierarchy(self) -> None:
        await self.session.execute(
            select(func.pg_advisory_xact_lock(_CATEGORY_HIERARCHY_LOCK_KEY))
        )

    async def get_by_id_active(self, categoria_id: int) -> Categoria | None:
        return await self.get_by_id(categoria_id, incluir_eliminados=False)

    async def get_active_ids(self, categoria_ids: Sequence[int]) -> set[int]:
        ids = sorted({int(categoria_id) for categoria_id in categoria_ids})
        if not ids:
            return set()
        result = await self.session.execute(
            select(Categoria.id).where(Categoria.id.in_(ids), Categoria.deleted_at.is_(None))
        )
        return {int(row[0]) for row in result.all()}

    async def get_by_id_active_for_update(self, categoria_id: int) -> Categoria | None:
        stmt = (
            select(Categoria)
            .where(Categoria.id == categoria_id, Categoria.deleted_at.is_(None))
            .with_for_update()
        )
        result = await self.session.execute(stmt)
        return result.scalars().first()

    async def has_active_children(self, categoria_id: int) -> bool:
        stmt = (
            select(Categoria.id)
            .where(Categoria.padre_id == categoria_id)
            .where(Categoria.deleted_at.is_(None))
            .limit(1)
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none() is not None

    async def has_active_associated_products(self, categoria_id: int) -> bool:
        """Return whether non-deleted products are associated with the category.

        Soft-deleted products do not block category deletion; unavailable products do.
        """
        stmt = (
            select(ProductoCategoria.producto_id)
            .join(Producto, Producto.id == ProductoCategoria.producto_id)
            .where(
                ProductoCategoria.categoria_id == categoria_id,
                Producto.deleted_at.is_(None),
            )
            .limit(1)
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none() is not None

    async def get_active_sibling_name_conflict(
        self,
        *,
        nombre: str,
        padre_id: int | None,
        exclude_id: int | None = None,
    ) -> Categoria | None:
        stmt = select(Categoria).where(
            Categoria.deleted_at.is_(None),
            func.lower(Categoria.nombre) == nombre.lower(),
        )
        if padre_id is None:
            stmt = stmt.where(Categoria.padre_id.is_(None))
        else:
            stmt = stmt.where(Categoria.padre_id == padre_id)
        if exclude_id is not None:
            stmt = stmt.where(Categoria.id != exclude_id)
        result = await self.session.execute(stmt.limit(1))
        return result.scalars().first()

    async def is_descendant(self, *, ancestor_id: int, candidate_id: int) -> bool:
        """Return True if candidate_id is ancestor_id itself or one of its descendants."""
        sql = text(
            """
            WITH RECURSIVE subtree AS (
                SELECT id, padre_id, ARRAY[id] AS path
                FROM categorias
                WHERE id = :ancestor_id AND deleted_at IS NULL
                UNION ALL
                SELECT c.id, c.padre_id, s.path || c.id
                FROM categorias c
                INNER JOIN subtree s ON c.padre_id = s.id
                WHERE c.deleted_at IS NULL AND NOT (c.id = ANY(s.path))
            )
            SELECT 1 FROM subtree WHERE id = :candidate_id LIMIT 1
            """
        )
        result = await self.session.execute(sql, {"ancestor_id": ancestor_id, "candidate_id": candidate_id})
        return result.scalar_one_or_none() is not None

    async def list_tree_rows(self) -> list[dict]:
        """Return active categories as flat rows ordered for tree assembly.

        Uses a recursive CTE rooted at active root categories and walks only
        active children, so soft-deleted rows are excluded from the whole tree.
        """
        sql = text(
            """
            WITH RECURSIVE tree AS (
                SELECT c.id, c.nombre, c.padre_id, ARRAY[c.id] AS path
                FROM categorias c
                WHERE c.padre_id IS NULL AND c.deleted_at IS NULL
                UNION ALL
                SELECT c.id, c.nombre, c.padre_id, t.path || c.id
                FROM categorias c
                INNER JOIN tree t ON c.padre_id = t.id
                WHERE c.deleted_at IS NULL AND NOT (c.id = ANY(t.path))
            )
            SELECT id, nombre, padre_id
            FROM tree
            ORDER BY path
            """
        )
        result = await self.session.execute(sql)
        return [dict(row._mapping) for row in result.all()]
