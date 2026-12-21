from __future__ import annotations

from sqlalchemy.exc import IntegrityError

from app.core.uow import UnitOfWork
from app.modules.ingredientes.model import Ingrediente
from app.modules.ingredientes.repository import IngredienteRepository
from app.shared.errors import ConflictError, InputValidationError, NotFoundError
from app.shared.sanitize import sanitize_text


def _normalize_nombre(nombre: str) -> str:
    cleaned = sanitize_text(nombre).strip()
    if not cleaned:
        raise InputValidationError(
            "Ingredient name is required.",
            errors=[{"field": "nombre", "message": "Ingredient name is required."}],
        )
    if len(cleaned) > 100:
        raise InputValidationError(
            "Ingredient name must be at most 100 characters.",
            errors=[{"field": "nombre", "message": "Ingredient name must be at most 100 characters."}],
        )
    return cleaned


def _repo(uow: UnitOfWork) -> IngredienteRepository:
    return IngredienteRepository(uow.session)


async def _get_active_ingredient_or_404(repo: IngredienteRepository, ingrediente_id: int) -> Ingrediente:
    ingredient = await repo.get_by_id_active(ingrediente_id)
    if ingredient is None:
        raise NotFoundError("Ingredient not found.")
    return ingredient


async def _ensure_unique_name(
    repo: IngredienteRepository,
    *,
    nombre: str,
    exclude_id: int | None = None,
) -> None:
    conflict = await repo.get_active_name_conflict(nombre=nombre, exclude_id=exclude_id)
    if conflict is not None:
        raise ConflictError("An ingredient with this name already exists.")


async def list_ingredients(
    uow: UnitOfWork,
    *,
    skip: int = 0,
    limit: int = 20,
    es_alergeno: bool | None = None,
) -> dict:
    repo = _repo(uow)
    page = await repo.list_active(skip=skip, limit=limit, es_alergeno=es_alergeno)
    return {
        "items": [
            {"id": item.id, "nombre": item.nombre, "es_alergeno": item.es_alergeno}
            for item in page.items
        ],
        "total": page.total,
        "skip": page.skip,
        "limit": page.limit,
    }


async def create_ingredient(uow: UnitOfWork, *, nombre: str, es_alergeno: bool) -> dict:
    repo = _repo(uow)
    normalized_nombre = _normalize_nombre(nombre)
    await _ensure_unique_name(repo, nombre=normalized_nombre)

    entity = Ingrediente(nombre=normalized_nombre, es_alergeno=es_alergeno)
    try:
        created = await repo.create(entity)
    except IntegrityError as exc:
        raise ConflictError("An ingredient with this name already exists.") from exc

    return {"id": created.id, "nombre": created.nombre, "es_alergeno": created.es_alergeno}


async def update_ingredient(
    uow: UnitOfWork,
    *,
    ingrediente_id: int,
    nombre: str,
    es_alergeno: bool,
) -> dict:
    repo = _repo(uow)
    ingredient = await _get_active_ingredient_or_404(repo, ingrediente_id)
    normalized_nombre = _normalize_nombre(nombre)
    await _ensure_unique_name(repo, nombre=normalized_nombre, exclude_id=ingrediente_id)

    try:
        updated = await repo.update(
            ingredient,
            {"nombre": normalized_nombre, "es_alergeno": es_alergeno},
        )
    except IntegrityError as exc:
        raise ConflictError("An ingredient with this name already exists.") from exc

    return {"id": updated.id, "nombre": updated.nombre, "es_alergeno": updated.es_alergeno}


async def delete_ingredient(uow: UnitOfWork, *, ingrediente_id: int) -> None:
    repo = _repo(uow)
    ingredient = await _get_active_ingredient_or_404(repo, ingrediente_id)
    await repo.soft_delete(ingredient)
