from __future__ import annotations

from sqlalchemy.exc import IntegrityError

from app.core.uow import UnitOfWork
from app.modules.categorias.model import Categoria
from app.modules.categorias.repository import CategoriaRepository
from app.shared.errors import ConflictError, InputValidationError, NotFoundError
from app.shared.sanitize import sanitize_text


def _normalize_nombre(nombre: str) -> str:
    cleaned = sanitize_text(nombre).strip()
    if not cleaned:
        raise InputValidationError(
            "Category name is required.",
            type_slug="category-name-required",
            errors=[{"field": "nombre", "message": "Category name is required."}],
        )
    if len(cleaned) > 100:
        raise InputValidationError(
            "Category name must be at most 100 characters.",
            type_slug="category-name-too-long",
            errors=[{"field": "nombre", "message": "Category name must be at most 100 characters."}],
        )
    return cleaned


def _build_tree(rows: list[dict]) -> list[dict]:
    nodes: dict[int, dict] = {}
    roots: list[dict] = []
    for row in rows:
        nodes[row["id"]] = {
            "id": row["id"],
            "nombre": row["nombre"],
            "padre_id": row["padre_id"],
            "subcategories": [],
        }
    for node in nodes.values():
        parent_id = node["padre_id"]
        if parent_id is None:
            roots.append(node)
        else:
            parent = nodes.get(parent_id)
            if parent is not None:
                parent["subcategories"].append(node)
            else:
                # Defensive fallback: orphan active node is exposed as root.
                roots.append(node)
    return roots


async def _get_active_category_or_404(
    repo: CategoriaRepository,
    categoria_id: int,
    *,
    for_update: bool = False,
) -> Categoria:
    category = (
        await repo.get_by_id_active_for_update(categoria_id)
        if for_update
        else await repo.get_by_id_active(categoria_id)
    )
    if category is None:
        raise NotFoundError("Category not found.", type_slug="category-not-found")
    return category


async def _validate_parent(
    repo: CategoriaRepository,
    *,
    parent_id: int | None,
    current_category_id: int | None = None,
) -> None:
    if parent_id is None:
        return
    if current_category_id is not None and parent_id == current_category_id:
        raise InputValidationError(
            "A category cannot be its own parent.",
            type_slug="category-self-parent",
            errors=[{"field": "padre_id", "message": "A category cannot be its own parent."}],
        )
    parent = await repo.get_by_id_active(parent_id)
    if parent is None:
        raise NotFoundError("Parent category not found.", type_slug="parent-category-not-found")
    if current_category_id is not None:
        creates_cycle = await repo.is_descendant(ancestor_id=current_category_id, candidate_id=parent_id)
        if creates_cycle:
            raise InputValidationError(
                "A category cannot be moved under one of its own descendants.",
                type_slug="category-cycle",
                errors=[{"field": "padre_id", "message": "A category cannot be moved under one of its own descendants."}],
            )


async def _ensure_unique_name(
    repo: CategoriaRepository,
    *,
    nombre: str,
    padre_id: int | None,
    exclude_id: int | None = None,
) -> None:
    conflict = await repo.get_active_sibling_name_conflict(
        nombre=nombre,
        padre_id=padre_id,
        exclude_id=exclude_id,
    )
    if conflict is not None:
        raise InputValidationError(
            "A category with this name already exists at the same level.",
            type_slug="duplicate-category",
            errors=[{"field": "nombre", "message": "A category with this name already exists at the same level."}],
        )


async def list_category_tree(uow: UnitOfWork) -> list[dict]:
    rows = await uow.categorias.list_tree_rows()
    return _build_tree(rows)


async def create_category(uow: UnitOfWork, *, nombre: str, padre_id: int | None = None) -> dict:
    repo = uow.categorias
    normalized_nombre = _normalize_nombre(nombre)
    if padre_id is not None:
        await repo.lock_hierarchy()
    await _validate_parent(repo, parent_id=padre_id)
    await _ensure_unique_name(repo, nombre=normalized_nombre, padre_id=padre_id)

    entity = Categoria(nombre=normalized_nombre, padre_id=padre_id)
    try:
        created = await repo.create(entity)
    except IntegrityError as exc:
        raise ConflictError("Category could not be created due to a constraint conflict.") from exc

    return {
        "id": created.id,
        "nombre": created.nombre,
        "padre_id": created.padre_id,
    }


async def update_category(
    uow: UnitOfWork,
    *,
    categoria_id: int,
    nombre: str,
    padre_id: int | None = None,
) -> dict:
    repo = uow.categorias
    await repo.lock_hierarchy()
    category = await _get_active_category_or_404(repo, categoria_id, for_update=True)
    normalized_nombre = _normalize_nombre(nombre)
    await _validate_parent(repo, parent_id=padre_id, current_category_id=categoria_id)
    await _ensure_unique_name(
        repo,
        nombre=normalized_nombre,
        padre_id=padre_id,
        exclude_id=categoria_id,
    )

    try:
        updated = await repo.update(category, {"nombre": normalized_nombre, "padre_id": padre_id})
    except IntegrityError as exc:
        raise ConflictError("Category could not be updated due to a constraint conflict.") from exc

    return {
        "id": updated.id,
        "nombre": updated.nombre,
        "padre_id": updated.padre_id,
    }


async def delete_category(uow: UnitOfWork, *, categoria_id: int) -> None:
    repo = uow.categorias
    await repo.lock_hierarchy()
    category = await _get_active_category_or_404(repo, categoria_id, for_update=True)

    if await repo.has_active_children(categoria_id):
        raise ConflictError(
            "Category has active child categories; reassign or remove them first.",
            type_slug="category-has-children",
        )
    if await repo.has_active_associated_products(categoria_id):
        raise ConflictError(
            "Category has active associated products; reassign them first.",
            type_slug="category-has-products",
        )

    await repo.soft_delete(category)
