from __future__ import annotations

from collections.abc import Sequence
from decimal import Decimal

from sqlalchemy import any_, delete, func, literal, not_, select, update
from sqlalchemy.dialects.postgresql import array
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.modules.categorias.model import Categoria
from app.modules.ingredientes.model import Ingrediente
from app.modules.productos.model import Producto, ProductoCategoria, ProductoIngrediente
from app.shared.pagination import Page
from app.shared.repositories.base import BaseRepository
from app.shared.sql import escape_like_term


class ProductoRepository(BaseRepository[Producto]):
    def __init__(self, session: AsyncSession):
        super().__init__(session, Producto)

    async def get_by_id_active(self, producto_id: int) -> Producto | None:
        return await self.get_by_id(producto_id, incluir_eliminados=False)

    def _category_subtree(self, categoria_id: int):
        """Recursive CTE over active categories rooted at categoria_id with cycle guard."""
        subtree = (
            select(
                Categoria.id.label("id"),
                array([Categoria.id]).label("path"),
            )
            .where(Categoria.id == categoria_id, Categoria.deleted_at.is_(None))
            .cte(name="categoria_subtree", recursive=True)
        )
        child = aliased(Categoria)
        return subtree.union_all(
            select(
                child.id,
                func.array_append(subtree.c.path, child.id),
            ).where(
                child.padre_id == subtree.c.id,
                child.deleted_at.is_(None),
                not_(child.id == any_(subtree.c.path)),
            )
        )

    def _catalog_filters(
        self,
        *,
        publico: bool,
        categoria_id: int | None,
        busqueda: str | None,
        precio_min: Decimal | None,
        precio_max: Decimal | None,
        disponible: bool | None,
        incluir_eliminados: bool,
        excluir_alergeno_ids: Sequence[int] | None,
    ) -> list:
        filters = []
        if publico:
            # Public reads never expose unavailable or soft-deleted products.
            filters.append(Producto.deleted_at.is_(None))
            filters.append(Producto.disponible.is_(True))
        else:
            if not incluir_eliminados:
                filters.append(Producto.deleted_at.is_(None))
            if disponible is not None:
                filters.append(Producto.disponible.is_(disponible))

        if categoria_id is not None:
            subtree = self._category_subtree(categoria_id)
            filters.append(
                select(ProductoCategoria.producto_id)
                .where(
                    ProductoCategoria.producto_id == Producto.id,
                    ProductoCategoria.categoria_id.in_(select(subtree.c.id)),
                )
                .correlate(Producto)
                .exists()
            )

        if busqueda:
            escaped = escape_like_term(busqueda)
            filters.append(Producto.nombre.ilike(f"%{escaped}%", escape="\\"))

        if precio_min is not None:
            filters.append(Producto.precio_base >= precio_min)
        if precio_max is not None:
            filters.append(Producto.precio_base <= precio_max)

        if excluir_alergeno_ids:
            filters.append(
                ~select(ProductoIngrediente.producto_id)
                .where(
                    ProductoIngrediente.producto_id == Producto.id,
                    ProductoIngrediente.ingrediente_id.in_(list(excluir_alergeno_ids)),
                )
                .correlate(Producto)
                .exists()
            )

        return filters

    async def list_catalog(
        self,
        *,
        skip: int = 0,
        limit: int = 20,
        publico: bool = True,
        categoria_id: int | None = None,
        busqueda: str | None = None,
        precio_min: Decimal | None = None,
        precio_max: Decimal | None = None,
        disponible: bool | None = None,
        incluir_eliminados: bool = False,
        excluir_alergeno_ids: Sequence[int] | None = None,
    ) -> Page[Producto]:
        filters = self._catalog_filters(
            publico=publico,
            categoria_id=categoria_id,
            busqueda=busqueda,
            precio_min=precio_min,
            precio_max=precio_max,
            disponible=disponible,
            incluir_eliminados=incluir_eliminados,
            excluir_alergeno_ids=excluir_alergeno_ids,
        )
        total_col = func.count().over().label("total_count")
        stmt = select(Producto, total_col)
        for condition in filters:
            stmt = stmt.where(condition)
        stmt = stmt.order_by(Producto.nombre.asc(), Producto.id.asc()).offset(skip).limit(limit)
        rows = (await self.session.execute(stmt)).all()
        if rows:
            items = [row[0] for row in rows]
            total = int(rows[0][1])
        elif skip > 0:
            # Out-of-range page returns no rows from the window query; compute the real filtered total.
            items = []
            total = await self.count(incluir_eliminados=True, filters=filters)
        else:
            items = []
            total = 0
        return Page[Producto](items=items, total=total, skip=skip, limit=limit)

    async def list_product_categories(self, producto_id: int) -> list[dict]:
        stmt = (
            select(
                Categoria.id.label("id"),
                Categoria.nombre.label("nombre"),
                ProductoCategoria.es_principal.label("es_principal"),
            )
            .join(ProductoCategoria, ProductoCategoria.categoria_id == Categoria.id)
            .where(ProductoCategoria.producto_id == producto_id)
            .order_by(ProductoCategoria.es_principal.desc(), Categoria.nombre.asc(), Categoria.id.asc())
        )
        result = await self.session.execute(stmt)
        return [dict(row._mapping) for row in result.all()]

    async def list_product_ingredients(self, producto_id: int) -> list[dict]:
        stmt = (
            select(
                Ingrediente.id.label("id"),
                Ingrediente.nombre.label("nombre"),
                Ingrediente.es_alergeno.label("es_alergeno"),
                ProductoIngrediente.es_removible.label("es_removible"),
            )
            .join(ProductoIngrediente, ProductoIngrediente.ingrediente_id == Ingrediente.id)
            .where(
                ProductoIngrediente.producto_id == producto_id,
                Ingrediente.deleted_at.is_(None),
            )
            .order_by(Ingrediente.nombre.asc(), Ingrediente.id.asc())
        )
        result = await self.session.execute(stmt)
        return [dict(row._mapping) for row in result.all()]

    async def replace_categories(self, producto_id: int, entries: Sequence[tuple[int, bool]]) -> None:
        """Replace the product's category associations with the given (categoria_id, es_principal) pairs."""
        await self.session.execute(delete(ProductoCategoria).where(ProductoCategoria.producto_id == producto_id))
        for categoria_id, es_principal in entries:
            self.session.add(
                ProductoCategoria(
                    producto_id=producto_id,
                    categoria_id=categoria_id,
                    es_principal=es_principal,
                )
            )
        await self.session.flush()

    async def replace_ingredients(self, producto_id: int, entries: Sequence[tuple[int, bool]]) -> None:
        """Replace the product's ingredient associations with the given (ingrediente_id, es_removible) pairs."""
        await self.session.execute(delete(ProductoIngrediente).where(ProductoIngrediente.producto_id == producto_id))
        for ingrediente_id, es_removible in entries:
            self.session.add(
                ProductoIngrediente(
                    producto_id=producto_id,
                    ingrediente_id=ingrediente_id,
                    es_removible=es_removible,
                )
            )
        await self.session.flush()

    async def update_availability(self, producto_id: int, disponible: bool) -> Producto | None:
        """Set availability on an active product; returns None when no active product matches."""
        stmt = (
            update(Producto)
            .where(Producto.id == producto_id, Producto.deleted_at.is_(None))
            .values(disponible=disponible, updated_at=func.now())
            .returning(Producto)
        )
        result = await self.session.execute(stmt, execution_options={"populate_existing": True})
        return result.scalars().one_or_none()

    async def increment_stock(self, producto_id: int, delta: int) -> Producto | None:
        """Atomically add delta to the stock of an active product.

        The non-negative guard lives in the UPDATE itself so concurrent decrements
        serialize on the row lock and can never overdraw. Returns None when no row
        was updated (product absent/deleted or the result would be negative).
        """
        stmt = (
            update(Producto)
            .where(
                Producto.id == producto_id,
                Producto.deleted_at.is_(None),
                (Producto.stock_cantidad + delta) >= 0,
            )
            .values(stock_cantidad=Producto.stock_cantidad + delta, updated_at=func.now())
            .returning(Producto)
        )
        result = await self.session.execute(stmt, execution_options={"populate_existing": True})
        return result.scalars().one_or_none()

    async def adjust_stock_for_order(self, producto_id: int, delta: int) -> Producto | None:
        """Atomically add delta to any product's stock, including soft-deleted rows.

        Order lines reference products via ON DELETE RESTRICT, so stock remains
        inventory even after the product was soft-deleted. The non-negative guard
        lives in the UPDATE itself so concurrent transitions serialize and can
        never overdraw. Returns None when the row is missing or stock would go
        negative.
        """
        stmt = (
            update(Producto)
            .where(Producto.id == producto_id, (Producto.stock_cantidad + delta) >= 0)
            .values(stock_cantidad=Producto.stock_cantidad + delta, updated_at=func.now())
            .returning(Producto)
        )
        result = await self.session.execute(stmt, execution_options={"populate_existing": True})
        return result.scalars().one_or_none()

    async def get_by_ids(self, producto_ids: Sequence[int]) -> dict[int, Producto]:
        """Fetch products (including soft-deleted rows) indexed by id."""
        ids = sorted({int(producto_id) for producto_id in producto_ids})
        if not ids:
            return {}
        stmt = select(Producto).where(Producto.id.in_(ids))
        result = await self.session.execute(stmt)
        return {producto.id: producto for producto in result.scalars().all()}

    async def lock_by_ids(self, producto_ids: Sequence[int]) -> list[Producto]:
        """Lock products (including soft-deleted rows) in id order to avoid deadlocks."""
        ids = sorted({int(producto_id) for producto_id in producto_ids})
        if not ids:
            return []
        stmt = select(Producto).where(Producto.id.in_(ids)).order_by(Producto.id).with_for_update()
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def removable_ingredient_ids_for(self, producto_ids: Sequence[int]) -> dict[int, set[int]]:
        """Map each product id to its removable ingredient ids."""
        ids = sorted({int(producto_id) for producto_id in producto_ids})
        if not ids:
            return {}
        stmt = (
            select(ProductoIngrediente.producto_id, ProductoIngrediente.ingrediente_id)
            .join(Ingrediente, Ingrediente.id == ProductoIngrediente.ingrediente_id)
            .where(
                ProductoIngrediente.producto_id.in_(ids),
                ProductoIngrediente.es_removible.is_(True),
                Ingrediente.deleted_at.is_(None),
            )
        )
        result = await self.session.execute(stmt)
        mapping: dict[int, set[int]] = {}
        for producto_id, ingrediente_id in result.all():
            mapping.setdefault(producto_id, set()).add(ingrediente_id)
        return mapping

    async def set_absolute_stock(self, producto_id: int, cantidad: int) -> Producto | None:
        """Atomically set the stock of an active product; negative values never match a row."""
        stmt = (
            update(Producto)
            .where(
                Producto.id == producto_id,
                Producto.deleted_at.is_(None),
                literal(cantidad) >= 0,
            )
            .values(stock_cantidad=cantidad, updated_at=func.now())
            .returning(Producto)
        )
        result = await self.session.execute(stmt, execution_options={"populate_existing": True})
        return result.scalars().one_or_none()
