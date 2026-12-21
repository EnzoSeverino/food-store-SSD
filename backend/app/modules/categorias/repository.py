from __future__ import annotations

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.categorias.model import Categoria
from app.modules.productos.model import Producto, ProductoCategoria
from app.shared.repositories.base import BaseRepository


class CategoriaRepository(BaseRepository[Categoria]):
    def __init__(self, session: AsyncSession):
        super().__init__(session, Categoria)

    async def get_by_id_active(self, categoria_id: int) -> Categoria | None:
        return await self.get_by_id(categoria_id, incluir_eliminados=False)

    async def list_active_children(self, categoria_id: int) -> list[Categoria]:
        stmt = (
            select(Categoria)
            .where(Categoria.padre_id == categoria_id)
            .where(Categoria.deleted_at.is_(None))
        )
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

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
            Categoria.nombre.ilike(nombre),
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
                SELECT id, padre_id
                FROM categorias
                WHERE id = :ancestor_id AND deleted_at IS NULL
                UNION ALL
                SELECT c.id, c.padre_id
                FROM categorias c
                INNER JOIN subtree s ON c.padre_id = s.id
                WHERE c.deleted_at IS NULL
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
                WHERE c.deleted_at IS NULL
            )
            SELECT id, nombre, padre_id
            FROM tree
            ORDER BY path
            """
        )
        result = await self.session.execute(sql)
        return [dict(row._mapping) for row in result.all()]
