from __future__ import annotations

import pytest

from app.core.uow import UnitOfWork
from app.modules.ingredientes.service import (
    create_ingredient,
    delete_ingredient,
    list_ingredients,
    update_ingredient,
)
from app.shared.errors import ConflictError, InputValidationError, NotFoundError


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
        with pytest.raises(NotFoundError):
            await delete_ingredient(uow, ingrediente_id=123456)

