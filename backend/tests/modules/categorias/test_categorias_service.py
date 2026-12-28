import pytest

from app.core.uow import UnitOfWork
from app.modules.categorias.service import (
    create_category,
    delete_category,
    list_category_tree,
    update_category,
)
from app.shared.errors import ConflictError, InputValidationError, NotFoundError


@pytest.mark.asyncio
async def test_create_root_and_child_and_list_tree_excludes_soft_deleted(db_session_factory):
    async with UnitOfWork(session_factory=db_session_factory) as uow:
        root = await create_category(uow, nombre="Bebidas")
        child = await create_category(uow, nombre="Gaseosas", padre_id=root["id"])
        deleted = await create_category(uow, nombre="Temporal")

    async with UnitOfWork(session_factory=db_session_factory) as uow:
        await delete_category(uow, categoria_id=deleted["id"])

    async with UnitOfWork(session_factory=db_session_factory) as uow:
        tree = await list_category_tree(uow)

    assert tree == [
        {
            "id": root["id"],
            "nombre": "Bebidas",
            "padre_id": None,
            "subcategories": [
                {
                    "id": child["id"],
                    "nombre": "Gaseosas",
                    "padre_id": root["id"],
                    "subcategories": [],
                }
            ],
        }
    ]


@pytest.mark.asyncio
async def test_duplicate_name_same_level_rejected_for_root_and_siblings(db_session_factory):
    async with UnitOfWork(session_factory=db_session_factory) as uow:
        root = await create_category(uow, nombre="Bebidas")
        await create_category(uow, nombre="Gaseosas", padre_id=root["id"])

    async with UnitOfWork(session_factory=db_session_factory) as uow:
        with pytest.raises(InputValidationError) as root_err:
            await create_category(uow, nombre="  bebidas  ")

    async with UnitOfWork(session_factory=db_session_factory) as uow:
        with pytest.raises(InputValidationError) as child_err:
            await create_category(uow, nombre="GASEOSAS", padre_id=root["id"])

    assert root_err.value.errors[0]["field"] == "nombre"
    assert child_err.value.errors[0]["field"] == "nombre"


@pytest.mark.asyncio
async def test_create_rejects_missing_parent(db_session_factory):
    async with UnitOfWork(session_factory=db_session_factory) as uow:
        with pytest.raises(NotFoundError):
            await create_category(uow, nombre="Hija", padre_id=999999)


@pytest.mark.asyncio
async def test_update_rejects_self_parent_and_cycle(db_session_factory):
    async with UnitOfWork(session_factory=db_session_factory) as uow:
        root = await create_category(uow, nombre="A")
        child = await create_category(uow, nombre="B", padre_id=root["id"])
        grandchild = await create_category(uow, nombre="C", padre_id=child["id"])

    async with UnitOfWork(session_factory=db_session_factory) as uow:
        with pytest.raises(InputValidationError) as self_err:
            await update_category(uow, categoria_id=root["id"], nombre="A", padre_id=root["id"])

    async with UnitOfWork(session_factory=db_session_factory) as uow:
        with pytest.raises(InputValidationError) as cycle_err:
            await update_category(uow, categoria_id=root["id"], nombre="A", padre_id=grandchild["id"])

    async with UnitOfWork(session_factory=db_session_factory) as uow:
        tree = await list_category_tree(uow)

    assert self_err.value.errors[0]["field"] == "padre_id"
    assert self_err.value.type_slug == "category-self-parent"
    assert cycle_err.value.errors[0]["field"] == "padre_id"
    assert cycle_err.value.type_slug == "category-cycle"
    # hierarchy unchanged
    assert tree[0]["id"] == root["id"]
    assert tree[0]["subcategories"][0]["id"] == child["id"]
    assert tree[0]["subcategories"][0]["subcategories"][0]["id"] == grandchild["id"]


@pytest.mark.asyncio
async def test_update_rejects_duplicate_name_at_same_level(db_session_factory):
    async with UnitOfWork(session_factory=db_session_factory) as uow:
        await create_category(uow, nombre="Bebidas")
        other = await create_category(uow, nombre="Comidas")

    async with UnitOfWork(session_factory=db_session_factory) as uow:
        with pytest.raises(InputValidationError) as err:
            await update_category(uow, categoria_id=other["id"], nombre="bebidas", padre_id=None)

    assert err.value.errors[0]["field"] == "nombre"

    async with UnitOfWork(session_factory=db_session_factory) as uow:
        stored = await uow.categorias.get_by_id(other["id"])
        assert stored.nombre == "Comidas"


@pytest.mark.asyncio
async def test_delete_blocked_by_active_child_and_valid_delete_soft_marks(db_session_factory):
    async with UnitOfWork(session_factory=db_session_factory) as uow:
        parent = await create_category(uow, nombre="Padre")
        child = await create_category(uow, nombre="Hijo", padre_id=parent["id"])

    async with UnitOfWork(session_factory=db_session_factory) as uow:
        with pytest.raises(ConflictError):
            await delete_category(uow, categoria_id=parent["id"])

    # deleting the child is allowed
    async with UnitOfWork(session_factory=db_session_factory) as uow:
        await delete_category(uow, categoria_id=child["id"])

    async with UnitOfWork(session_factory=db_session_factory) as uow:
        deleted_child = await uow.categorias.get_by_id(child["id"], incluir_eliminados=True)
        active_child = await uow.categorias.get_by_id(child["id"])

    assert deleted_child is not None
    assert deleted_child.deleted_at is not None
    assert active_child is None


@pytest.mark.asyncio
async def test_delete_blocked_by_active_associated_products(db_session_factory, monkeypatch):
    async with UnitOfWork(session_factory=db_session_factory) as uow:
        cat = await create_category(uow, nombre="Con productos")

    async def fake_has_active_associated_products(self, categoria_id: int) -> bool:
        return True

    monkeypatch.setattr(
        "app.modules.categorias.repository.CategoriaRepository.has_active_associated_products",
        fake_has_active_associated_products,
    )

    async with UnitOfWork(session_factory=db_session_factory) as uow:
        with pytest.raises(ConflictError):
            await delete_category(uow, categoria_id=cat["id"])

    async with UnitOfWork(session_factory=db_session_factory) as uow:
        still_there = await uow.categorias.get_by_id(cat["id"])
        assert still_there is not None
        assert still_there.deleted_at is None
