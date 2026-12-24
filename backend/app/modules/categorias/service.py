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
            errors=[{"field": "nombre", "message": "Category name is required."}],
        )
    if len(cleaned) > 100:
        raise InputValidationError(
            "Category name must be at most 100 characters.",
            errors=[{"field": "nombre", "message": "Category name must be at most 100 characters."}],
        )
    return cleaned


def _repo(uow: UnitOfWork) -> CategoriaRepository:
    return CategoriaRepository(uow.session)


def _category_to_node(category: Categoria) -> dict:
    return {
        "id": category.id,
        "nombre": category.nombre,
        "padre_id": category.padre_id,
        "subcategories": [],
    }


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
        raise NotFoundError("Category not found.")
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
            errors=[{"field": "padre_id", "message": "A category cannot be its own parent."}],
        )
    parent = await repo.get_by_id_active(parent_id)
    if parent is None:
        raise NotFoundError("Parent category not found.")
    if current_category_id is not None:
        creates_cycle = await repo.is_descendant(ancestor_id=current_category_id, candidate_id=parent_id)
        if creates_cycle:
            raise InputValidationError(
                "A category cannot be moved under one of its own descendants.",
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
            errors=[{"field": "nombre", "message": "A category with this name already exists at the same level."}],
        )


async def list_category_tree(uow: UnitOfWork) -> list[dict]:
    repo = _repo(uow)
    rows = await repo.list_tree_rows()
    return _build_tree(rows)


async def create_category(uow: UnitOfWork, *, nombre: str, padre_id: int | None = None) -> dict:
    repo = _repo(uow)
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
    repo = _repo(uow)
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
    repo = _repo(uow)
    await repo.lock_hierarchy()
    category = await _get_active_category_or_404(repo, categoria_id, for_update=True)

    if await repo.has_active_children(categoria_id):
        raise ConflictError("Category has active child categories; reassign or remove them first.")
    if await repo.has_active_associated_products(categoria_id):
        raise ConflictError("Category has active associated products; reassign them first.")

    await repo.soft_delete(category)
