from __future__ import annotations

from decimal import Decimal

import pytest

from app.core.uow import UnitOfWork
from app.modules.ingredientes.service import (
    create_ingredient,
    delete_ingredient,
    list_ingredients,
    update_ingredient,
)
from app.modules.productos.model import Producto, ProductoIngrediente
from app.shared.errors import ConflictError, InputValidationError, NotFoundError
from app.shared.models import utc_now


@pytest.mark.asyncio
async def test_create_list_filter_and_soft_delete_excludes_from_default_reads(db_session_factory):
    async with UnitOfWork(session_factory=db_session_factory) as uow:
        leche = await create_ingredient(uow, nombre="Leche", es_alergeno=True)
        harina = await create_ingredient(uow, nombre="Harina", es_alergeno=False)
        deleted = await create_ingredient(uow, nombre="Azucar", es_alergeno=False)

    async with UnitOfWork(session_factory=db_session_factory) as uow:
        await delete_ingredient(uow, ingrediente_id=deleted["id"])

    async with UnitOfWork(session_factory=db_session_factory) as uow:
        page = await list_ingredients(uow, skip=0, limit=10)
        allergens = await list_ingredients(uow, skip=0, limit=10, es_alergeno=True)

    assert page["total"] == 2
    assert [item["nombre"] for item in page["items"]] == ["Harina", "Leche"]
    assert allergens["total"] == 1
    assert allergens["items"][0]["id"] == leche["id"]
    assert allergens["items"][0]["es_alergeno"] is True
    assert harina["es_alergeno"] is False


@pytest.mark.asyncio
async def test_create_rejects_duplicate_name_case_insensitively(db_session_factory):
    async with UnitOfWork(session_factory=db_session_factory) as uow:
        await create_ingredient(uow, nombre="Leche", es_alergeno=True)

    async with UnitOfWork(session_factory=db_session_factory) as uow:
        with pytest.raises(ConflictError):
            await create_ingredient(uow, nombre="  leche  ", es_alergeno=False)


@pytest.mark.asyncio
async def test_create_rejects_blank_name(db_session_factory):
    async with UnitOfWork(session_factory=db_session_factory) as uow:
        with pytest.raises(InputValidationError) as err:
            await create_ingredient(uow, nombre="   ", es_alergeno=False)

    assert err.value.errors[0]["field"] == "nombre"


@pytest.mark.asyncio
async def test_update_rejects_name_conflict_and_missing(db_session_factory):
    async with UnitOfWork(session_factory=db_session_factory) as uow:
        a = await create_ingredient(uow, nombre="Leche", es_alergeno=True)
        b = await create_ingredient(uow, nombre="Huevo", es_alergeno=True)

    async with UnitOfWork(session_factory=db_session_factory) as uow:
        with pytest.raises(ConflictError):
            await update_ingredient(uow, ingrediente_id=b["id"], nombre="LECHE", es_alergeno=False)

    async with UnitOfWork(session_factory=db_session_factory) as uow:
        with pytest.raises(NotFoundError):
            await update_ingredient(uow, ingrediente_id=999999, nombre="X", es_alergeno=False)

    async with UnitOfWork(session_factory=db_session_factory) as uow:
        stored = await uow.ingredientes.get_by_id(a["id"])
        assert stored.nombre == "Leche"


@pytest.mark.asyncio
async def test_delete_missing_raises_not_found(db_session_factory):
    async with UnitOfWork(session_factory=db_session_factory) as uow:
        with pytest.raises(NotFoundError) as err:
            await delete_ingredient(uow, ingrediente_id=123456)
    assert err.value.type_slug == "ingredient-not-found"


@pytest.mark.asyncio
async def test_delete_blocked_by_active_product_and_allowed_for_soft_deleted_product(
    db_session_factory,
):
    async with UnitOfWork(session_factory=db_session_factory) as uow:
        en_uso = await create_ingredient(uow, nombre="Queso", es_alergeno=True)
        solo_eliminado = await create_ingredient(uow, nombre="Trufa", es_alergeno=False)

        active_product = await uow.productos.create(
            Producto(
                nombre="Burger Queso",
                descripcion="Con queso",
                imagen_url="https://example.com/burger.png",
                precio_base=Decimal("100.00"),
            )
        )
        await uow.producto_ingredientes.create(
            ProductoIngrediente(
                producto_id=active_product.id,
                ingrediente_id=en_uso["id"],
                es_removible=True,
            )
        )

        deleted_product = await uow.productos.create(
            Producto(
                nombre="Burger Antigua",
                descripcion="Eliminada",
                imagen_url="https://example.com/old.png",
                precio_base=Decimal("120.00"),
                deleted_at=utc_now(),
            )
        )
        await uow.producto_ingredientes.create(
            ProductoIngrediente(
                producto_id=deleted_product.id,
                ingrediente_id=solo_eliminado["id"],
                es_removible=False,
            )
        )

    async with UnitOfWork(session_factory=db_session_factory) as uow:
        with pytest.raises(ConflictError) as err:
            await delete_ingredient(uow, ingrediente_id=en_uso["id"])
    assert err.value.type_slug == "ingredient-in-use"

    async with UnitOfWork(session_factory=db_session_factory) as uow:
        still_active = await uow.ingredientes.get_by_id_active(en_uso["id"])
        assert still_active is not None
        await delete_ingredient(uow, ingrediente_id=solo_eliminado["id"])

    async with UnitOfWork(session_factory=db_session_factory) as uow:
        assert await uow.ingredientes.get_by_id_active(solo_eliminado["id"]) is None


@pytest.mark.asyncio
async def test_product_ingredient_queries_exclude_soft_deleted_ingredients(db_session_factory):
    async with UnitOfWork(session_factory=db_session_factory) as uow:
        activo = await create_ingredient(uow, nombre="Tomate", es_alergeno=False)
        borrado = await create_ingredient(uow, nombre="Legacy", es_alergeno=False)
        product = await uow.productos.create(
            Producto(
                nombre="Ensalada",
                descripcion="Fresca",
                imagen_url="https://example.com/salad.png",
                precio_base=Decimal("80.00"),
            )
        )
        await uow.productos.replace_ingredients(
            product.id,
            [(activo["id"], True), (borrado["id"], True)],
        )
        borrado_entity = await uow.ingredientes.get_by_id_active(borrado["id"])
        assert borrado_entity is not None
        await uow.ingredientes.soft_delete(borrado_entity)

    async with UnitOfWork(session_factory=db_session_factory) as uow:
        ingredients = await uow.productos.list_product_ingredients(product.id)
        removable = await uow.productos.removable_ingredient_ids_for([product.id])

    assert [item["id"] for item in ingredients] == [activo["id"]]
    assert removable == {product.id: {activo["id"]}}

