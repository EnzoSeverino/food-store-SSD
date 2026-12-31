from __future__ import annotations

from collections.abc import Sequence
from decimal import Decimal

from sqlalchemy.exc import IntegrityError

from app.core.uow import UnitOfWork
from app.modules.productos.model import Producto
from app.modules.productos.services.serializers import (
    _get_active_product_or_404,
    _management_detail,
)
from app.modules.productos.services.validation import (
    _normalize_imagen_url,
    _normalize_precio,
    _normalize_text,
    _validate_category_entries,
    _validate_ingredient_entries,
    _validate_stock_cantidad,
)
from app.shared.errors import ConflictError, InputValidationError, NotFoundError
from app.shared.schemas import INT32_MAX, INT32_MIN


async def create_product(
    uow: UnitOfWork,
    *,
    nombre: str,
    descripcion: str,
    imagen_url: str,
    precio_base: Decimal,
    stock_cantidad: int = 0,
    disponible: bool = True,
    categorias: Sequence[tuple[int, bool]] = (),
    ingredientes: Sequence[tuple[int, bool]] = (),
) -> dict:
    repo = uow.productos
    clean_nombre = _normalize_text(nombre, field="nombre", max_length=150)
    clean_descripcion = _normalize_text(descripcion, field="descripcion", max_length=2000)
    clean_imagen_url = _normalize_imagen_url(imagen_url)
    clean_precio = _normalize_precio(precio_base)
    _validate_stock_cantidad(stock_cantidad)

    cat_entries = await _validate_category_entries(uow, categorias)
    ing_entries = await _validate_ingredient_entries(uow, repo, None, ingredientes)

    entity = Producto(
        nombre=clean_nombre,
        descripcion=clean_descripcion,
        imagen_url=clean_imagen_url,
        precio_base=clean_precio,
        stock_cantidad=stock_cantidad,
        disponible=disponible,
    )
    try:
        created = await repo.create(entity)
    except IntegrityError as exc:
        raise ConflictError("Product could not be created due to a constraint conflict.") from exc

    try:
        if cat_entries:
            await repo.replace_categories(created.id, cat_entries)
        if ing_entries:
            await repo.replace_ingredients(created.id, ing_entries)
    except IntegrityError as exc:
        raise ConflictError("Product relations could not be updated due to a constraint conflict.") from exc
    return await _management_detail(repo, created)


async def update_product(
    uow: UnitOfWork,
    *,
    producto_id: int,
    nombre: str,
    descripcion: str,
    imagen_url: str,
    precio_base: Decimal,
    disponible: bool | None = None,
    categorias: Sequence[tuple[int, bool]] | None = None,
    ingredientes: Sequence[tuple[int, bool]] | None = None,
) -> dict:
    repo = uow.productos
    producto = await _get_active_product_or_404(repo, producto_id)
    clean_nombre = _normalize_text(nombre, field="nombre", max_length=150)
    clean_descripcion = _normalize_text(descripcion, field="descripcion", max_length=2000)
    clean_imagen_url = _normalize_imagen_url(imagen_url)
    clean_precio = _normalize_precio(precio_base)

    cat_entries = None
    if categorias is not None:
        cat_entries = await _validate_category_entries(uow, categorias)
    ing_entries = None
    if ingredientes is not None:
        ing_entries = await _validate_ingredient_entries(uow, repo, producto_id, ingredientes)

    data: dict = {
        "nombre": clean_nombre,
        "descripcion": clean_descripcion,
        "imagen_url": clean_imagen_url,
        "precio_base": clean_precio,
    }
    if disponible is not None:
        data["disponible"] = disponible
    try:
        updated = await repo.update(producto, data)
    except IntegrityError as exc:
        raise ConflictError("Product could not be updated due to a constraint conflict.") from exc

    try:
        if cat_entries is not None:
            await repo.replace_categories(producto_id, cat_entries)
        if ing_entries is not None:
            await repo.replace_ingredients(producto_id, ing_entries)
    except IntegrityError as exc:
        raise ConflictError("Product relations could not be updated due to a constraint conflict.") from exc
    return await _management_detail(repo, updated)


async def delete_product(uow: UnitOfWork, *, producto_id: int) -> None:
    repo = uow.productos
    producto = await _get_active_product_or_404(repo, producto_id)
    await repo.soft_delete(producto)


async def replace_product_categories(
    uow: UnitOfWork,
    *,
    producto_id: int,
    categorias: Sequence[tuple[int, bool]],
) -> dict:
    repo = uow.productos
    producto = await _get_active_product_or_404(repo, producto_id)
    entries = await _validate_category_entries(uow, categorias)
    try:
        await repo.replace_categories(producto_id, entries)
    except IntegrityError as exc:
        raise ConflictError("Product categories could not be updated due to a constraint conflict.") from exc
    return await _management_detail(repo, producto)


async def replace_product_ingredients(
    uow: UnitOfWork,
    *,
    producto_id: int,
    ingredientes: Sequence[tuple[int, bool]],
) -> dict:
    repo = uow.productos
    producto = await _get_active_product_or_404(repo, producto_id)
    entries = await _validate_ingredient_entries(uow, repo, producto_id, ingredientes)
    try:
        await repo.replace_ingredients(producto_id, entries)
    except IntegrityError as exc:
        raise ConflictError("Product ingredients could not be updated due to a constraint conflict.") from exc
    return await _management_detail(repo, producto)


async def set_product_availability(uow: UnitOfWork, *, producto_id: int, disponible: bool) -> dict:
    repo = uow.productos
    updated = await repo.update_availability(producto_id, disponible)
    if updated is None:
        raise NotFoundError("Product not found.")
    return await _management_detail(repo, updated)


async def adjust_product_stock(
    uow: UnitOfWork,
    *,
    producto_id: int,
    cantidad: int,
    operacion: str = "incremento",
) -> dict:
    repo = uow.productos
    if isinstance(cantidad, bool) or not isinstance(cantidad, int):
        raise InputValidationError(
            "Stock quantity must be an integer.",
            errors=[{"field": "cantidad", "message": "Stock quantity must be an integer."}],
        )
    if cantidad < INT32_MIN or cantidad > INT32_MAX:
        raise InputValidationError(
            f"Stock quantity must be between {INT32_MIN} and {INT32_MAX}.",
            errors=[{"field": "cantidad", "message": f"Stock quantity must be between {INT32_MIN} and {INT32_MAX}."}],
        )
    if operacion == "absoluto":
        if cantidad < 0:
            raise InputValidationError(
                "Absolute stock cannot be negative.",
                errors=[{"field": "cantidad", "message": "Absolute stock cannot be negative."}],
            )
        updated = await repo.set_absolute_stock(producto_id, cantidad)
    elif operacion == "incremento":
        updated = await repo.increment_stock(producto_id, cantidad)
    else:
        raise InputValidationError(
            "operacion must be 'incremento' or 'absoluto'.",
            errors=[{"field": "operacion", "message": "operacion must be 'incremento' or 'absoluto'."}],
        )

    if updated is None:
        existing = await repo.get_by_id_active(producto_id)
        if existing is None:
            raise NotFoundError("Product not found.")
        raise ConflictError(
            "Stock adjustment would result in negative stock.",
            type_slug="negative-stock",
        )
    return await _management_detail(repo, updated)
