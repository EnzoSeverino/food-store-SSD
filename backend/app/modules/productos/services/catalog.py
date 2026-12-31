from __future__ import annotations

from collections.abc import Sequence
from decimal import Decimal

from app.core.uow import UnitOfWork
from app.modules.productos.services.serializers import (
    _management_detail,
    _management_summary,
    _public_detail,
    _public_summary,
)
from app.modules.productos.services.validation import (
    _normalize_price_bound,
    parse_excluir_alergenos,
)
from app.shared.errors import InputValidationError, NotFoundError
from app.shared.sanitize import sanitize_text


async def list_public_allergens(uow: UnitOfWork) -> list[dict]:
    """List active allergen ingredients for the public catalog filter."""
    items = await uow.ingredientes.list_active_allergens()
    return [{"id": item.id, "nombre": item.nombre} for item in items]


async def list_products(
    uow: UnitOfWork,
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
    excluir_alergenos: str | Sequence[int] | None = None,
) -> dict:
    if publico:
        disponible = None
        incluir_eliminados = False

    if categoria_id is not None:
        if await uow.categorias.get_by_id(categoria_id) is None:
            raise NotFoundError("Category not found.")

    min_bound = _normalize_price_bound(precio_min, field="precio_min")
    max_bound = _normalize_price_bound(precio_max, field="precio_max")
    if min_bound is not None and max_bound is not None and min_bound > max_bound:
        raise InputValidationError(
            "precio_min cannot be greater than precio_max.",
            errors=[
                {"field": "precio_min", "message": "precio_min cannot be greater than precio_max."},
                {"field": "precio_max", "message": "precio_min cannot be greater than precio_max."},
            ],
        )

    term: str | None = None
    if busqueda is not None:
        cleaned = sanitize_text(busqueda).strip()
        if len(cleaned) > 100:
            raise InputValidationError(
                "busqueda must be at most 100 characters.",
                errors=[{"field": "busqueda", "message": "busqueda must be at most 100 characters."}],
            )
        term = cleaned or None

    if isinstance(excluir_alergenos, str) or excluir_alergenos is None:
        alergeno_ids = parse_excluir_alergenos(excluir_alergenos)
    else:
        alergeno_ids = [int(item) for item in excluir_alergenos]

    repo = uow.productos
    page = await repo.list_catalog(
        skip=skip,
        limit=limit,
        publico=publico,
        categoria_id=categoria_id,
        busqueda=term,
        precio_min=min_bound,
        precio_max=max_bound,
        disponible=disponible,
        incluir_eliminados=incluir_eliminados,
        excluir_alergeno_ids=alergeno_ids or None,
    )
    summary = _public_summary if publico else _management_summary
    return {
        "items": [summary(item) for item in page.items],
        "total": page.total,
        "skip": page.skip,
        "limit": page.limit,
    }


async def get_product(
    uow: UnitOfWork,
    *,
    producto_id: int,
    publico: bool = True,
    incluir_eliminados: bool = False,
) -> dict:
    repo = uow.productos
    if publico:
        producto = await repo.get_by_id(producto_id)
        if producto is None or not producto.disponible:
            raise NotFoundError("Product not found.")
        return await _public_detail(repo, producto)

    producto = await repo.get_by_id(producto_id, incluir_eliminados=incluir_eliminados)
    if producto is None:
        raise NotFoundError("Product not found.")
    return await _management_detail(repo, producto)
