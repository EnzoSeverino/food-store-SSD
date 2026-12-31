from __future__ import annotations

import re
from collections.abc import Sequence
from decimal import Decimal, InvalidOperation

from app.core.uow import UnitOfWork
from app.modules.productos.repository import ProductoRepository
from app.shared.errors import InputValidationError
from app.shared.sanitize import sanitize_text, validate_http_url
from app.shared.schemas import INT32_MAX, INT64_MAX

_ASCII_DIGITS_RE = re.compile(r"^[0-9]+$")
MAX_EXCLUIR_ALERGENOS = 50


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
        active_ids = await uow.categorias.get_active_ids(ids)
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
        ingredients_by_id = await uow.ingredientes.get_deleted_map_by_ids(ids)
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
