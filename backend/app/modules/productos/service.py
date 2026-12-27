from __future__ import annotations

import re
from collections.abc import Sequence
from decimal import Decimal, InvalidOperation

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.core.uow import UnitOfWork
from app.modules.categorias.model import Categoria
from app.modules.ingredientes.model import Ingrediente
from app.modules.productos.model import Producto
from app.modules.productos.repository import ProductoRepository
from app.shared.errors import ConflictError, InputValidationError, NotFoundError
from app.shared.sanitize import sanitize_text, validate_http_url
from app.shared.schemas import INT32_MAX, INT32_MIN, INT64_MAX

_ASCII_DIGITS_RE = re.compile(r"^[0-9]+$")
MAX_EXCLUIR_ALERGENOS = 50


async def list_public_allergens(uow: UnitOfWork) -> list[dict]:
    """List active allergen ingredients for the public catalog filter."""
    items = await uow.ingredientes.list_active_allergens()
    return [{"id": item.id, "nombre": item.nombre} for item in items]


def _normalize_text(value: str, *, field: str, max_length: int) -> str:
    cleaned = sanitize_text(value).strip()
    if not cleaned:
        raise InputValidationError(
            f"{field} is required.",
            errors=[{"field": field, "message": f"{field} is required."}],
        )
    if len(cleaned) > max_length:
        raise InputValidationError(
            f"{field} must be at most {max_length} characters.",
            errors=[{"field": field, "message": f"{field} must be at most {max_length} characters."}],
        )
    return cleaned


def _normalize_precio(precio: Decimal) -> Decimal:
    try:
        value = Decimal(precio)
    except (InvalidOperation, TypeError, ValueError) as exc:
        raise InputValidationError(
            "Price must be a valid number.",
            errors=[{"field": "precio_base", "message": "Price must be a valid number."}],
        ) from exc
    if not value.is_finite() or value <= 0:
        raise InputValidationError(
            "Price must be greater than zero.",
            errors=[{"field": "precio_base", "message": "Price must be greater than zero."}],
        )
    if value != value.quantize(Decimal("0.01")):
        raise InputValidationError(
            "Price must have at most two decimals.",
            errors=[{"field": "precio_base", "message": "Price must have at most two decimals."}],
        )
    return value


def _normalize_price_bound(value: Decimal | None, *, field: str) -> Decimal | None:
    if value is None:
        return None
    try:
        bound = Decimal(value)
    except (InvalidOperation, TypeError, ValueError) as exc:
        raise InputValidationError(
            f"{field} must be a valid number.",
            errors=[{"field": field, "message": f"{field} must be a valid number."}],
        ) from exc
    if not bound.is_finite() or bound < 0:
        raise InputValidationError(
            f"{field} must be zero or greater.",
            errors=[{"field": field, "message": f"{field} must be zero or greater."}],
        )
    if bound != bound.quantize(Decimal("0.01")):
        raise InputValidationError(
            f"{field} must have at most two decimals.",
            errors=[{"field": field, "message": f"{field} must have at most two decimals."}],
        )
    return bound


def _normalize_imagen_url(value: str) -> str:
    try:
        return validate_http_url(value, max_length=500)
    except ValueError as exc:
        raise InputValidationError(
            str(exc),
            errors=[{"field": "imagen_url", "message": str(exc)}],
        ) from exc


def _validate_stock_cantidad(cantidad: int) -> None:
    if isinstance(cantidad, bool) or not isinstance(cantidad, int) or cantidad < 0 or cantidad > INT32_MAX:
        raise InputValidationError(
            f"Stock quantity must be an integer between 0 and {INT32_MAX}.",
            errors=[{
                "field": "stock_cantidad",
                "message": f"Stock quantity must be an integer between 0 and {INT32_MAX}.",
            }],
        )


def parse_excluir_alergenos(raw: str | None) -> list[int]:
    """Parse a comma-separated list of positive ingredient ids for allergen exclusion."""
    if raw is None or not raw.strip():
        return []
    parts = raw.split(",")
    if len(parts) > MAX_EXCLUIR_ALERGENOS:
        raise InputValidationError(
            f"excluir_alergenos must contain at most {MAX_EXCLUIR_ALERGENOS} identifiers.",
            errors=[{
                "field": "excluir_alergenos",
                "message": f"excluir_alergenos must contain at most {MAX_EXCLUIR_ALERGENOS} identifiers.",
            }],
        )
    parsed: list[int] = []
    for part in parts:
        value = part.strip()
        if not value or not _ASCII_DIGITS_RE.fullmatch(value):
            raise InputValidationError(
                "excluir_alergenos must be a comma-separated list of positive integers.",
                errors=[{
                    "field": "excluir_alergenos",
                    "message": "excluir_alergenos must be a comma-separated list of positive integers.",
                }],
            )
        numero = int(value)
        if numero <= 0 or numero > INT64_MAX:
            raise InputValidationError(
                "excluir_alergenos must contain positive 64-bit integers.",
                errors=[{
                    "field": "excluir_alergenos",
                    "message": "excluir_alergenos must contain positive 64-bit integers.",
                }],
            )
        parsed.append(numero)
    return list(dict.fromkeys(parsed))


def _public_summary(producto: Producto) -> dict:
    return {
        "id": producto.id,
        "nombre": producto.nombre,
        "descripcion": producto.descripcion,
        "imagen_url": producto.imagen_url,
        "precio_base": producto.precio_base,
        "disponible": producto.disponible,
        "hay_stock": producto.stock_cantidad > 0,
    }


def _management_summary(producto: Producto) -> dict:
    return {
        "id": producto.id,
        "nombre": producto.nombre,
        "descripcion": producto.descripcion,
        "imagen_url": producto.imagen_url,
        "precio_base": producto.precio_base,
        "disponible": producto.disponible,
        "stock_cantidad": producto.stock_cantidad,
        "hay_stock": producto.stock_cantidad > 0,
        "deleted_at": producto.deleted_at,
    }


async def _public_detail(repo: ProductoRepository, producto: Producto) -> dict:
    data = _public_summary(producto)
    data["categorias"] = await repo.list_product_categories(producto.id)
    data["ingredientes"] = await repo.list_product_ingredients(producto.id)
    return data


async def _management_detail(repo: ProductoRepository, producto: Producto) -> dict:
    data = _management_summary(producto)
    data["categorias"] = await repo.list_product_categories(producto.id)
    data["ingredientes"] = await repo.list_product_ingredients(producto.id)
    return data


async def _get_active_product_or_404(repo: ProductoRepository, producto_id: int) -> Producto:
    producto = await repo.get_by_id_active(producto_id)
    if producto is None:
        raise NotFoundError("Product not found.")
    return producto


async def _validate_category_entries(
    uow: UnitOfWork,
    entries: Sequence[tuple[int, bool]],
) -> list[tuple[int, bool]]:
    normalized = [(int(categoria_id), bool(es_principal)) for categoria_id, es_principal in entries]
    ids = [categoria_id for categoria_id, _ in normalized]
    if len(ids) != len(set(ids)):
        raise InputValidationError(
            "Duplicate category identifiers are not allowed.",
            errors=[{"field": "categorias", "message": "Duplicate category identifiers are not allowed."}],
        )

    principal_indexes = [index for index, (_, es_principal) in enumerate(normalized) if es_principal]
    if len(principal_indexes) > 1:
        raise InputValidationError(
            "At most one category can be principal.",
            errors=[{"field": "categorias", "message": "At most one category can be principal."}],
        )
    if normalized and not principal_indexes:
        first_id, _ = normalized[0]
        normalized[0] = (first_id, True)

    if ids:
        result = await uow.session.execute(
            select(Categoria.id).where(Categoria.id.in_(ids), Categoria.deleted_at.is_(None))
        )
        active_ids = {int(row[0]) for row in result.all()}
        for categoria_id, _ in normalized:
            if categoria_id not in active_ids:
                raise InputValidationError(
                    f"Category {categoria_id} does not exist or is not active.",
                    errors=[{
                        "field": "categorias",
                        "message": f"Category {categoria_id} does not exist or is not active.",
                    }],
                )
    return normalized


async def _validate_ingredient_entries(
    uow: UnitOfWork,
    repo: ProductoRepository,
    producto_id: int | None,
    entries: Sequence[tuple[int, bool]],
) -> list[tuple[int, bool]]:
    normalized = [(int(ingrediente_id), bool(es_removible)) for ingrediente_id, es_removible in entries]
    ids = [ingrediente_id for ingrediente_id, _ in normalized]
    if len(ids) != len(set(ids)):
        raise InputValidationError(
            "Duplicate ingredient identifiers are not allowed.",
            errors=[{"field": "ingredientes", "message": "Duplicate ingredient identifiers are not allowed."}],
        )

    existing_ids: set[int] = set()
    if producto_id is not None:
        existing_ids = {row["id"] for row in await repo.list_product_ingredients(producto_id)}

    if ids:
        result = await uow.session.execute(
            select(Ingrediente.id, Ingrediente.deleted_at).where(Ingrediente.id.in_(ids))
        )
        ingredients_by_id = {int(row[0]): row[1] for row in result.all()}
        for ingrediente_id, _ in normalized:
            if ingrediente_id not in ingredients_by_id:
                raise InputValidationError(
                    f"Ingredient {ingrediente_id} does not exist.",
                    errors=[{
                        "field": "ingredientes",
                        "message": f"Ingredient {ingrediente_id} does not exist.",
                    }],
                )
            if ingredients_by_id[ingrediente_id] is not None and ingrediente_id not in existing_ids:
                raise InputValidationError(
                    f"Ingredient {ingrediente_id} is not active.",
                    errors=[{
                        "field": "ingredientes",
                        "message": f"Ingredient {ingrediente_id} is not active.",
                    }],
                )
    return normalized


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
