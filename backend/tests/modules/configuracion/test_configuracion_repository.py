from __future__ import annotations

from datetime import datetime, timezone

import pytest

from app.core.uow import UnitOfWork
from app.modules.configuracion.repository import ConfiguracionRepository
from tests.modules.admin.helpers import seed_admin_user


async def _seed_actor(session_factory, email: str = "admin@example.com") -> int:
    return await seed_admin_user(email=email, nombre="Ada", apellido="Lovelace", session_factory=session_factory)


@pytest.mark.asyncio
async def test_uow_registers_configuracion_repository(db_session_factory):
    async with UnitOfWork(db_session_factory) as uow:
        assert isinstance(uow.configuracion, ConfiguracionRepository)


@pytest.mark.asyncio
async def test_apply_changes_inserts_rows_with_audit_fields(db_session_factory):
    actor_id = await _seed_actor(db_session_factory)
    timestamp = datetime(2026, 12, 24, 15, 30, 45, 123456, tzinfo=timezone.utc)

    async with UnitOfWork(db_session_factory) as uow:
        await uow.configuracion.apply_changes(
            {"costo_envio": "60.00"},
            actor_id=actor_id,
            actualizado_en=timestamp,
        )

    async with UnitOfWork(db_session_factory) as uow:
        row = await uow.configuracion.get("costo_envio")

    assert row is not None
    assert row.clave == "costo_envio"
    assert row.valor == "60.00"
    assert row.actualizado_por_id == actor_id
    assert row.actualizado_en == timestamp


@pytest.mark.asyncio
async def test_apply_changes_updates_existing_row_and_mixes_missing_keys(db_session_factory):
    actor_id = await _seed_actor(db_session_factory)
    first_ts = datetime(2026, 12, 24, 10, 0, tzinfo=timezone.utc)
    second_ts = datetime(2026, 12, 24, 11, 0, tzinfo=timezone.utc)

    async with UnitOfWork(db_session_factory) as uow:
        await uow.configuracion.apply_changes(
            {"costo_envio": "60.00", "zona_entrega": "Rosario"},
            actor_id=actor_id,
            actualizado_en=first_ts,
        )
        await uow.configuracion.apply_changes(
            {"costo_envio": "75.00", "mensaje_sistema": "Hola"},
            actor_id=actor_id,
            actualizado_en=second_ts,
        )

    async with UnitOfWork(db_session_factory) as uow:
        rows = {row.clave: row for row in await uow.configuracion.list_all()}

    assert rows["costo_envio"].valor == "75.00"
    assert rows["costo_envio"].actualizado_en == second_ts
    assert rows["costo_envio"].actualizado_por_id == actor_id
    assert rows["zona_entrega"].valor == "Rosario"
    assert rows["zona_entrega"].actualizado_en == first_ts
    assert rows["mensaje_sistema"].valor == "Hola"
    assert rows["mensaje_sistema"].actualizado_en == second_ts


@pytest.mark.asyncio
async def test_upsert_on_conflict_updates_existing_row(db_session_factory):
    actor_id = await _seed_actor(db_session_factory)
    timestamp = datetime(2026, 12, 24, 12, 0, tzinfo=timezone.utc)

    async with UnitOfWork(db_session_factory) as uow:
        await uow.configuracion.upsert(
            "horario_atencion",
            "Lunes a viernes de 08:00 a 20:00",
            actor_id=actor_id,
            actualizado_en=timestamp,
        )
        await uow.configuracion.upsert(
            "horario_atencion",
            "Lunes a sábado de 08:00 a 22:00",
            actor_id=None,
            actualizado_en=timestamp,
        )

    async with UnitOfWork(db_session_factory) as uow:
        row = await uow.configuracion.get("horario_atencion")

    assert row is not None
    assert row.valor == "Lunes a sábado de 08:00 a 22:00"
    assert row.actualizado_por_id is None
    assert row.actualizado_en == timestamp


@pytest.mark.asyncio
async def test_list_all_orders_rows_by_clave_and_get_returns_none_for_missing(db_session_factory):
    actor_id = await _seed_actor(db_session_factory)
    timestamp = datetime(2026, 12, 24, 13, 0, tzinfo=timezone.utc)

    async with UnitOfWork(db_session_factory) as uow:
        assert await uow.configuracion.get("costo_envio") is None
        await uow.configuracion.apply_changes(
            {
                "zona_entrega": "Rosario",
                "costo_envio": "60.00",
                "mensaje_sistema": "Hola",
            },
            actor_id=actor_id,
            actualizado_en=timestamp,
        )
        rows = await uow.configuracion.list_all()

    assert [row.clave for row in rows] == ["costo_envio", "mensaje_sistema", "zona_entrega"]


@pytest.mark.asyncio
async def test_apply_changes_with_no_changes_is_a_no_op(db_session_factory):
    async with UnitOfWork(db_session_factory) as uow:
        await uow.configuracion.apply_changes({}, actor_id=None)
        assert await uow.configuracion.list_all() == []


@pytest.mark.asyncio
async def test_failed_transaction_rolls_back_inserts_and_updates(db_session_factory):
    actor_id = await _seed_actor(db_session_factory)
    first_ts = datetime(2026, 12, 24, 10, 0, tzinfo=timezone.utc)
    second_ts = datetime(2026, 12, 24, 11, 0, tzinfo=timezone.utc)

    async with UnitOfWork(db_session_factory) as uow:
        await uow.configuracion.apply_changes(
            {"costo_envio": "60.00"},
            actor_id=actor_id,
            actualizado_en=first_ts,
        )

    with pytest.raises(RuntimeError, match="boom"):
        async with UnitOfWork(db_session_factory) as uow:
            await uow.configuracion.apply_changes(
                {"costo_envio": "99.00", "zona_entrega": "Rosario"},
                actor_id=actor_id,
                actualizado_en=second_ts,
            )
            raise RuntimeError("boom")

    async with UnitOfWork(db_session_factory) as uow:
        rows = {row.clave: row for row in await uow.configuracion.list_all()}

    assert list(rows) == ["costo_envio"]
    assert rows["costo_envio"].valor == "60.00"
    assert rows["costo_envio"].actualizado_en == first_ts
