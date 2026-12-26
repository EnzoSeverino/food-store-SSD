from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC
from decimal import Decimal

import pytest

from app.core.uow import UnitOfWork
from app.modules.configuracion.catalog import (
    DECIMAL_ERROR,
    TEXT_EMPTY_ERROR,
    TEXT_TOO_LONG_ERROR,
)
from app.modules.configuracion.schemas import ActualizarConfiguracionRequest
from app.modules.configuracion.service import (
    actualizar_configuracion,
    listar_configuracion,
    obtener_costo_envio,
)
from app.shared.auth import AuthenticatedUser
from app.shared.errors import InputValidationError
from tests.modules.admin.helpers import seed_admin_user


@dataclass
class Actor:
    auth: AuthenticatedUser
    id: int


async def _seed_actor(
    session_factory,
    *,
    email: str = "admin@example.com",
    nombre: str = "Ada",
    apellido: str = "Lovelace",
    deleted: bool = False,
) -> Actor:
    user_id = await seed_admin_user(
        email=email,
        nombre=nombre,
        apellido=apellido,
        deleted=deleted,
        session_factory=session_factory,
    )
    async with UnitOfWork(session_factory) as uow:
        user = await uow.usuarios.get_by_id(user_id, incluir_eliminados=True)
    assert user is not None
    return Actor(auth=AuthenticatedUser(user=user, roles=["ADMIN"]), id=user_id)


def _request(*items: tuple[str, str] | dict) -> ActualizarConfiguracionRequest:
    payload = []
    for item in items:
        if isinstance(item, dict):
            payload.append(item)
        else:
            payload.append({"clave": item[0], "valor": item[1]})
    return ActualizarConfiguracionRequest(items=payload)


@pytest.mark.asyncio
async def test_listar_configuracion_returns_catalog_defaults_without_audit(db_session_factory):
    async with UnitOfWork(db_session_factory) as uow:
        response = await listar_configuracion(uow)

    assert [item.clave for item in response.items] == [
        "costo_envio",
        "horario_atencion",
        "mensaje_sistema",
        "zona_entrega",
    ]
    assert [(item.clave, item.tipo, item.valor) for item in response.items] == [
        ("costo_envio", "decimal", "50.00"),
        ("horario_atencion", "texto", "Lunes a domingo de 09:00 a 23:00"),
        ("mensaje_sistema", "texto", "Bienvenido a Food Store"),
        ("zona_entrega", "texto", "Ciudad Autónoma de Buenos Aires"),
    ]
    for item in response.items:
        assert item.actualizado_por_id is None
        assert item.actualizado_por is None
        assert item.actualizado_en is None


@pytest.mark.asyncio
async def test_listar_configuracion_merges_stored_values_and_resolves_actor_names(
    db_session_factory,
):
    ada = await _seed_actor(db_session_factory)
    grace = await _seed_actor(
        db_session_factory,
        email="grace@example.com",
        nombre="Grace",
        apellido="Hopper",
        deleted=True,
    )

    async with UnitOfWork(db_session_factory) as uow:
        await uow.configuracion.apply_changes(
            {"costo_envio": "75.00"},
            actor_id=ada.id,
        )
    async with UnitOfWork(db_session_factory) as uow:
        await uow.configuracion.apply_changes(
            {"zona_entrega": "Rosario"},
            actor_id=grace.id,
        )

    async with UnitOfWork(db_session_factory) as uow:
        response = await listar_configuracion(uow)

    by_key = {item.clave: item for item in response.items}
    assert by_key["costo_envio"].valor == "75.00"
    assert by_key["costo_envio"].tipo == "decimal"
    assert by_key["costo_envio"].actualizado_por_id == ada.id
    assert by_key["costo_envio"].actualizado_por == "Ada Lovelace"
    assert by_key["costo_envio"].actualizado_en is not None
    assert by_key["zona_entrega"].valor == "Rosario"
    assert by_key["zona_entrega"].actualizado_por_id == grace.id
    assert by_key["zona_entrega"].actualizado_por == "Grace Hopper"
    assert by_key["horario_atencion"].valor == "Lunes a domingo de 09:00 a 23:00"
    assert by_key["horario_atencion"].actualizado_por is None
    assert by_key["mensaje_sistema"].actualizado_en is None


@pytest.mark.asyncio
async def test_listar_configuracion_invalid_stored_value_uses_default_and_keeps_audit(
    db_session_factory,
):
    admin = await _seed_actor(db_session_factory)
    from datetime import datetime

    timestamp = datetime(2026, 12, 24, 12, 0, tzinfo=UTC)
    async with UnitOfWork(db_session_factory) as uow:
        await uow.configuracion.upsert(
            "costo_envio",
            "abc",
            actor_id=admin.id,
            actualizado_en=timestamp,
        )

    async with UnitOfWork(db_session_factory) as uow:
        response = await listar_configuracion(uow)

    by_key = {item.clave: item for item in response.items}
    assert by_key["costo_envio"].valor == "50.00"
    assert by_key["costo_envio"].actualizado_por_id == admin.id
    assert by_key["costo_envio"].actualizado_por == "Ada Lovelace"
    assert by_key["costo_envio"].actualizado_en == timestamp


@pytest.mark.asyncio
async def test_listar_configuracion_missing_actor_falls_back_to_usuario_id(db_session_factory):
    admin = await _seed_actor(db_session_factory)
    async with UnitOfWork(db_session_factory) as uow:
        await uow.configuracion.apply_changes({"costo_envio": "60.00"}, actor_id=admin.id)

    async with UnitOfWork(db_session_factory) as uow:
        real_execute = uow.session.execute

        class _EmptyScalars:
            def all(self):
                return []

        class _EmptyResult:
            def scalars(self):
                return _EmptyScalars()

        async def _missing_actors(stmt, *args, **kwargs):
            if "FROM usuarios" in str(stmt):
                return _EmptyResult()
            return await real_execute(stmt, *args, **kwargs)

        uow.session.execute = _missing_actors  # type: ignore[method-assign]
        response = await listar_configuracion(uow)

    by_key = {item.clave: item for item in response.items}
    assert by_key["costo_envio"].actualizado_por_id == admin.id
    assert by_key["costo_envio"].actualizado_por == f"Usuario {admin.id}"


@pytest.mark.asyncio
async def test_actualizar_configuracion_rejects_unknown_key_and_persists_nothing(
    db_session_factory,
):
    admin = await _seed_actor(db_session_factory)

    async with UnitOfWork(db_session_factory) as uow:
        with pytest.raises(InputValidationError) as exc_info:
            await actualizar_configuracion(
                uow,
                actor=admin.auth,
                data=_request(("desconocida", "x")),
            )

    assert exc_info.value.errors == [
        {"field": "items.0.clave", "message": 'Unknown configuration key "desconocida".'}
    ]
    async with UnitOfWork(db_session_factory) as uow:
        assert await uow.configuracion.list_all() == []


@pytest.mark.asyncio
async def test_actualizar_configuracion_rejects_duplicate_key(db_session_factory):
    admin = await _seed_actor(db_session_factory)

    async with UnitOfWork(db_session_factory) as uow:
        with pytest.raises(InputValidationError) as exc_info:
            await actualizar_configuracion(
                uow,
                actor=admin.auth,
                data=_request(("costo_envio", "60"), ("costo_envio", "70")),
            )

    assert exc_info.value.errors == [
        {"field": "items.1.clave", "message": 'Duplicate configuration key "costo_envio".'}
    ]
    async with UnitOfWork(db_session_factory) as uow:
        assert await uow.configuracion.list_all() == []


@pytest.mark.parametrize(
    "valor",
    ["-1", "-0.01", "1.234", "abc", "100000000", "99999999.999", "1e3", "1,5", ".5", "5."],
)
@pytest.mark.asyncio
async def test_actualizar_configuracion_rejects_invalid_decimal_values(
    db_session_factory, valor
):
    admin = await _seed_actor(db_session_factory)

    async with UnitOfWork(db_session_factory) as uow:
        with pytest.raises(InputValidationError) as exc_info:
            await actualizar_configuracion(
                uow,
                actor=admin.auth,
                data=_request(("costo_envio", valor)),
            )

    assert exc_info.value.errors == [
        {"field": "items.0.valor", "message": DECIMAL_ERROR}
    ]
    async with UnitOfWork(db_session_factory) as uow:
        assert await uow.configuracion.list_all() == []


@pytest.mark.parametrize(
    "valor, expected_message",
    [
        ("", TEXT_EMPTY_ERROR),
        ("   ", TEXT_EMPTY_ERROR),
        ("a" * 201, TEXT_TOO_LONG_ERROR),
    ],
)
@pytest.mark.asyncio
async def test_actualizar_configuracion_rejects_invalid_text_values(
    db_session_factory, valor, expected_message
):
    admin = await _seed_actor(db_session_factory)

    async with UnitOfWork(db_session_factory) as uow:
        with pytest.raises(InputValidationError) as exc_info:
            await actualizar_configuracion(
                uow,
                actor=admin.auth,
                data=_request(("mensaje_sistema", valor)),
            )

    assert exc_info.value.errors == [
        {"field": "items.0.valor", "message": expected_message}
    ]
    async with UnitOfWork(db_session_factory) as uow:
        assert await uow.configuracion.list_all() == []


@pytest.mark.asyncio
async def test_actualizar_configuracion_collects_all_validation_errors(db_session_factory):
    admin = await _seed_actor(db_session_factory)

    async with UnitOfWork(db_session_factory) as uow:
        with pytest.raises(InputValidationError) as exc_info:
            await actualizar_configuracion(
                uow,
                actor=admin.auth,
                data=_request(
                    ("desconocida", "x"),
                    ("costo_envio", "-5"),
                    ("zona_entrega", "   "),
                    ("mensaje_sistema", "a" * 201),
                    ("costo_envio", "10"),
                ),
            )

    assert exc_info.value.errors == [
        {"field": "items.0.clave", "message": 'Unknown configuration key "desconocida".'},
        {"field": "items.1.valor", "message": DECIMAL_ERROR},
        {"field": "items.2.valor", "message": TEXT_EMPTY_ERROR},
        {"field": "items.3.valor", "message": TEXT_TOO_LONG_ERROR},
        {"field": "items.4.clave", "message": 'Duplicate configuration key "costo_envio".'},
    ]
    async with UnitOfWork(db_session_factory) as uow:
        assert await uow.configuracion.list_all() == []


@pytest.mark.asyncio
async def test_actualizar_configuracion_normalizes_decimal_and_returns_full_list(
    db_session_factory,
):
    admin = await _seed_actor(db_session_factory)

    async with UnitOfWork(db_session_factory) as uow:
        response = await actualizar_configuracion(
            uow,
            actor=admin.auth,
            data=_request(("costo_envio", "60")),
        )

    assert [item.clave for item in response.items] == [
        "costo_envio",
        "horario_atencion",
        "mensaje_sistema",
        "zona_entrega",
    ]
    costo = response.items[0]
    assert costo.valor == "60.00"
    assert costo.actualizado_por_id == admin.id
    assert costo.actualizado_por == "Ada Lovelace"
    assert costo.actualizado_en is not None

    async with UnitOfWork(db_session_factory) as uow:
        rows = {row.clave: row for row in await uow.configuracion.list_all()}
    assert list(rows) == ["costo_envio"]
    assert rows["costo_envio"].valor == "60.00"
    assert rows["costo_envio"].actualizado_por_id == admin.id


@pytest.mark.asyncio
async def test_actualizar_configuracion_updates_multiple_keys_atomically(db_session_factory):
    admin = await _seed_actor(db_session_factory)

    async with UnitOfWork(db_session_factory) as uow:
        response = await actualizar_configuracion(
            uow,
            actor=admin.auth,
            data=_request(
                ("costo_envio", "75"),
                ("zona_entrega", "  Rosario  "),
            ),
        )

    by_key = {item.clave: item for item in response.items}
    assert by_key["costo_envio"].valor == "75.00"
    assert by_key["zona_entrega"].valor == "Rosario"
    for clave in ("costo_envio", "zona_entrega"):
        assert by_key[clave].actualizado_por_id == admin.id
        assert by_key[clave].actualizado_por == "Ada Lovelace"
        assert by_key[clave].actualizado_en is not None

    async with UnitOfWork(db_session_factory) as uow:
        rows = {row.clave: row for row in await uow.configuracion.list_all()}
    assert set(rows) == {"costo_envio", "zona_entrega"}
    assert rows["costo_envio"].valor == "75.00"
    assert rows["zona_entrega"].valor == "Rosario"


@pytest.mark.asyncio
async def test_actualizar_configuracion_failed_batch_persists_nothing(db_session_factory):
    first = await _seed_actor(db_session_factory)
    second = await _seed_actor(db_session_factory, email="second@example.com", nombre="Alan", apellido="Turing")

    async with UnitOfWork(db_session_factory) as uow:
        await actualizar_configuracion(
            uow,
            actor=first.auth,
            data=_request(("zona_entrega", "Rosario")),
        )

    async with UnitOfWork(db_session_factory) as uow:
        before = {row.clave: row for row in await uow.configuracion.list_all()}
    before_ts = before["zona_entrega"].actualizado_en

    async with UnitOfWork(db_session_factory) as uow:
        with pytest.raises(InputValidationError):
            await actualizar_configuracion(
                uow,
                actor=second.auth,
                data=_request(("zona_entrega", "Cordoba"), ("costo_envio", "-10")),
            )

    async with UnitOfWork(db_session_factory) as uow:
        after = {row.clave: row for row in await uow.configuracion.list_all()}
    assert list(after) == ["zona_entrega"]
    assert after["zona_entrega"].valor == "Rosario"
    assert after["zona_entrega"].actualizado_por_id == first.id
    assert after["zona_entrega"].actualizado_en == before_ts


@pytest.mark.asyncio
async def test_actualizar_configuracion_unchanged_value_preserves_audit(db_session_factory):
    first = await _seed_actor(db_session_factory)
    second = await _seed_actor(db_session_factory, email="second@example.com", nombre="Alan", apellido="Turing")

    async with UnitOfWork(db_session_factory) as uow:
        first_response = await actualizar_configuracion(
            uow,
            actor=first.auth,
            data=_request(("costo_envio", "75.00")),
        )
    first_item = first_response.items[0]
    original_ts = first_item.actualizado_en
    assert original_ts is not None

    async with UnitOfWork(db_session_factory) as uow:
        second_response = await actualizar_configuracion(
            uow,
            actor=second.auth,
            data=_request(("costo_envio", "75")),
        )

    costo = second_response.items[0]
    assert costo.valor == "75.00"
    assert costo.actualizado_por_id == first.id
    assert costo.actualizado_por == "Ada Lovelace"
    assert costo.actualizado_en == original_ts

    async with UnitOfWork(db_session_factory) as uow:
        row = await uow.configuracion.get("costo_envio")
    assert row is not None
    assert row.actualizado_por_id == first.id
    assert row.actualizado_en == original_ts


@pytest.mark.asyncio
async def test_sending_default_value_without_stored_row_writes_nothing(db_session_factory):
    admin = await _seed_actor(db_session_factory)

    async with UnitOfWork(db_session_factory) as uow:
        response = await actualizar_configuracion(
            uow,
            actor=admin.auth,
            data=_request(("costo_envio", "50"), ("mensaje_sistema", "Bienvenido a Food Store")),
        )

    assert all(item.actualizado_por_id is None for item in response.items)
    assert all(item.actualizado_en is None for item in response.items)
    async with UnitOfWork(db_session_factory) as uow:
        assert await uow.configuracion.list_all() == []


@pytest.mark.asyncio
async def test_obtener_costo_envio_defaults_configured_and_unreadable(db_session_factory):
    admin = await _seed_actor(db_session_factory)

    async with UnitOfWork(db_session_factory) as uow:
        assert await obtener_costo_envio(uow) == Decimal("50.00")

    async with UnitOfWork(db_session_factory) as uow:
        await uow.configuracion.apply_changes({"costo_envio": "75"}, actor_id=admin.id)
    async with UnitOfWork(db_session_factory) as uow:
        assert await obtener_costo_envio(uow) == Decimal("75.00")

    async with UnitOfWork(db_session_factory) as uow:
        await uow.configuracion.upsert("costo_envio", "no-es-un-numero", actor_id=admin.id)
    async with UnitOfWork(db_session_factory) as uow:
        assert await obtener_costo_envio(uow) == Decimal("50.00")


@pytest.mark.asyncio
async def test_actualizar_configuracion_repairs_corrupt_row_with_default_value(db_session_factory):
    first = await _seed_actor(db_session_factory)
    second = await _seed_actor(
        db_session_factory,
        email="repair@example.com",
        nombre="Grace",
        apellido="Hopper",
    )
    async with UnitOfWork(db_session_factory) as uow:
        await uow.configuracion.upsert("costo_envio", "abc-corrupto", actor_id=first.id)

    async with UnitOfWork(db_session_factory) as uow:
        response = await actualizar_configuracion(
            uow,
            actor=second.auth,
            data=_request(("costo_envio", "50.00")),
        )

    costo = next(item for item in response.items if item.clave == "costo_envio")
    assert costo.valor == "50.00"
    assert costo.actualizado_por_id == second.id
    assert costo.actualizado_por == "Grace Hopper"
    async with UnitOfWork(db_session_factory) as uow:
        row = await uow.configuracion.get("costo_envio")
    assert row is not None and row.valor == "50.00"
    assert row.actualizado_por_id == second.id
