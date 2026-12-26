from __future__ import annotations

from decimal import Decimal

from sqlalchemy import select

from app.core.uow import UnitOfWork
from app.modules.configuracion.catalog import (
    CONFIG_CATALOG,
    DEFAULT_COSTO_ENVIO,
    normalize_config_value,
)
from app.modules.configuracion.model import Configuracion
from app.modules.configuracion.schemas import (
    ActualizarConfiguracionRequest,
    ConfiguracionItemRead,
    ConfiguracionListResponse,
    ConfiguracionPublicaResponse,
)
from app.modules.pedidos.schemas import money
from app.modules.usuarios.model import Usuario
from app.shared.auth import AuthenticatedUser
from app.shared.errors import InputValidationError

INVALID_CONFIG_DATA = "Invalid configuration data."


def _effective_value(clave: str, row: Configuracion | None) -> str:
    default = CONFIG_CATALOG[clave].default
    if row is None:
        return default
    try:
        return normalize_config_value(clave, row.valor)
    except ValueError:
        return default


async def _build_items(
    uow: UnitOfWork,
    rows_by_clave: dict[str, Configuracion],
) -> list[ConfiguracionItemRead]:
    actor_ids = sorted(
        {
            row.actualizado_por_id
            for row in rows_by_clave.values()
            if row.actualizado_por_id is not None
        }
    )
    actor_names: dict[int, str] = {}
    if actor_ids:
        result = await uow.session.execute(select(Usuario).where(Usuario.id.in_(actor_ids)))
        users_by_id = {user.id: user for user in result.scalars().all()}
        for actor_id in actor_ids:
            user = users_by_id.get(actor_id)
            if user is None:
                actor_names[actor_id] = f"Usuario {actor_id}"
            else:
                actor_names[actor_id] = f"{user.nombre} {user.apellido}".strip() or user.email

    items: list[ConfiguracionItemRead] = []
    for clave, entry in CONFIG_CATALOG.items():
        row = rows_by_clave.get(clave)
        if row is None:
            items.append(
                ConfiguracionItemRead(
                    clave=clave,
                    valor=entry.default,
                    tipo=entry.tipo,
                    actualizado_por_id=None,
                    actualizado_por=None,
                    actualizado_en=None,
                )
            )
            continue

        actor_id = row.actualizado_por_id
        items.append(
            ConfiguracionItemRead(
                clave=clave,
                valor=_effective_value(clave, row),
                tipo=entry.tipo,
                actualizado_por_id=actor_id,
                actualizado_por=actor_names.get(actor_id) if actor_id is not None else None,
                actualizado_en=row.actualizado_en,
            )
        )
    return items


def _rows_by_clave(rows: list[Configuracion]) -> dict[str, Configuracion]:
    return {row.clave: row for row in rows if row.clave in CONFIG_CATALOG}


def _current_stored_or_default(clave: str, row: Configuracion | None) -> str:
    if row is None:
        return CONFIG_CATALOG[clave].default
    return row.valor


async def listar_configuracion(uow: UnitOfWork) -> ConfiguracionListResponse:
    rows = await uow.configuracion.list_all()
    return ConfiguracionListResponse(items=await _build_items(uow, _rows_by_clave(rows)))


async def obtener_configuracion_publica(uow: UnitOfWork) -> ConfiguracionPublicaResponse:
    rows_by_clave = _rows_by_clave(await uow.configuracion.list_all())
    values = {
        clave: _effective_value(clave, rows_by_clave.get(clave))
        for clave in CONFIG_CATALOG
    }
    return ConfiguracionPublicaResponse(
        costo_envio=money(Decimal(values["costo_envio"])),
        horario_atencion=values["horario_atencion"],
        mensaje_sistema=values["mensaje_sistema"],
        zona_entrega=values["zona_entrega"],
    )


async def actualizar_configuracion(
    uow: UnitOfWork,
    *,
    actor: AuthenticatedUser,
    data: ActualizarConfiguracionRequest,
) -> ConfiguracionListResponse:
    errores: list[dict[str, str]] = []
    vistos: set[str] = set()
    validos: dict[str, str] = {}

    for index, item in enumerate(data.items):
        clave = item.clave
        if clave not in CONFIG_CATALOG:
            errores.append(
                {
                    "field": f"items.{index}.clave",
                    "message": f'Unknown configuration key "{clave}".',
                }
            )
            continue
        if clave in vistos:
            errores.append(
                {
                    "field": f"items.{index}.clave",
                    "message": f'Duplicate configuration key "{clave}".',
                }
            )
            continue
        vistos.add(clave)
        try:
            validos[clave] = normalize_config_value(clave, item.valor)
        except ValueError as exc:
            errores.append({"field": f"items.{index}.valor", "message": str(exc)})

    if errores:
        raise InputValidationError(INVALID_CONFIG_DATA, errors=errores)

    existing = _rows_by_clave(await uow.configuracion.list_all())
    cambios = {
        clave: valor
        for clave, valor in validos.items()
        if valor != _current_stored_or_default(clave, existing.get(clave))
    }

    if cambios:
        updated_rows = await uow.configuracion.apply_changes(cambios, actor_id=actor.id)
        existing.update(updated_rows)

    return ConfiguracionListResponse(items=await _build_items(uow, existing))


async def obtener_costo_envio(uow: UnitOfWork) -> Decimal:
    row = await uow.configuracion.get("costo_envio")
    valor = row.valor if row is not None else None
    try:
        normalized = (
            normalize_config_value("costo_envio", valor) if valor is not None else DEFAULT_COSTO_ENVIO
        )
    except ValueError:
        normalized = DEFAULT_COSTO_ENVIO
    return money(Decimal(normalized))
