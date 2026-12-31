from __future__ import annotations

from datetime import date
from decimal import Decimal

from app.core.uow import UnitOfWork
from app.modules.pagos.schemas import serialize_pago
from app.modules.pedidos.services.common import (
    MANAGEMENT_ROLES,
    ORDER_NOT_FOUND,
    _normalize_estado,
    _normalize_optional,
    _resolve_visibility_scope,
)
from app.shared.auth import AuthenticatedUser
from app.shared.errors import ForbiddenError, InputValidationError, NotFoundError
from app.shared.money import money


async def listar_pedidos(
    uow: UnitOfWork,
    *,
    actor: AuthenticatedUser,
    skip: int = 0,
    limit: int = 20,
    estado: str | None = None,
    desde: date | None = None,
    hasta: date | None = None,
    busqueda: str | None = None,
    solo_propios: bool = False,
) -> dict:
    """List orders visible to the caller, newest first, with filters and pagination."""
    if desde is not None and hasta is not None and desde > hasta:
        raise InputValidationError(
            "Invalid date range.",
            errors=[{"field": "hasta", "message": "Start date must be on or before end date."}],
        )

    usuario_id = _resolve_visibility_scope(actor, solo_propios=solo_propios)
    estado_normalizado = _normalize_estado(estado) or None
    result = await uow.pedidos.list_visible(
        usuario_id=usuario_id,
        estado=estado_normalizado,
        desde=desde,
        hasta=hasta,
        busqueda=_normalize_optional(busqueda),
        skip=skip,
        limit=limit,
    )
    return {
        "items": result.items,
        "total": result.total,
        "skip": result.skip,
        "limit": result.limit,
    }


async def _serializar_historial(uow: UnitOfWork, pedido_id: int) -> list[dict]:
    """Build chronological history entries with resolved actor display names."""
    rows = await uow.historial_estados_pedido.list_by_pedido(pedido_id)
    actor_ids = sorted({row.usuario_id for row in rows if row.usuario_id is not None})
    users = await uow.usuarios.get_by_ids(actor_ids) if actor_ids else {}

    result_items: list[dict] = []
    for row in rows:
        if row.usuario_id is None:
            actor_name = "SISTEMA"
        else:
            user = users.get(row.usuario_id)
            if user is None:
                actor_name = f"Usuario {row.usuario_id}"
            else:
                actor_name = f"{user.nombre} {user.apellido}".strip() or user.email
        result_items.append(
            {
                "id": row.id,
                "pedido_id": row.pedido_id,
                "estado_desde": row.estado_desde,
                "estado_nuevo": row.estado_nuevo,
                "usuario_id": row.usuario_id,
                "actor": actor_name,
                "motivo": row.motivo,
                "created_at": row.created_at,
            }
        )
    return result_items


async def obtener_historial(uow: UnitOfWork, pedido_id: int, actor: AuthenticatedUser) -> list[dict]:
    """Return the append-only transition history ordered chronologically."""
    pedido = await uow.pedidos.get_by_id(pedido_id)
    if pedido is None:
        raise NotFoundError(ORDER_NOT_FOUND)

    actor_roles = set(actor.roles or [])
    if not actor_roles.intersection(MANAGEMENT_ROLES):
        if "CLIENT" not in actor_roles or pedido.usuario_id != actor.id:
            raise ForbiddenError("You do not have permission to view this order history.")

    return await _serializar_historial(uow, pedido_id)


async def obtener_pedido(uow: UnitOfWork, pedido_id: int, actor: AuthenticatedUser) -> dict:
    """Return full order detail honoring role/ownership visibility rules."""
    pedido = await uow.pedidos.get_by_id(pedido_id)
    if pedido is None:
        raise NotFoundError(ORDER_NOT_FOUND)

    scope_usuario_id = _resolve_visibility_scope(actor)
    if scope_usuario_id is not None and pedido.usuario_id != scope_usuario_id:
        raise ForbiddenError("You do not have permission to view this order.")

    lines = await uow.detalles_pedido.list_by_pedido(pedido_id)
    ingredient_ids = sorted(
        {
            int(ingrediente_id)
            for line in lines
            for ingrediente_id in (line.personalizacion or [])
        }
    )
    names = await uow.ingredientes.get_names_by_ids(ingredient_ids)

    items: list[dict] = []
    subtotal = Decimal("0.00")
    for line in lines:
        personalizacion = list(line.personalizacion) if line.personalizacion else []
        line_subtotal = money(line.precio_snapshot * line.cantidad)
        subtotal += line_subtotal
        items.append(
            {
                "producto_id": line.producto_id,
                "nombre_snapshot": line.nombre_snapshot,
                "precio_snapshot": line.precio_snapshot,
                "cantidad": line.cantidad,
                "personalizacion": personalizacion,
                "exclusiones": [
                    {
                        "ingrediente_id": ingrediente_id,
                        "nombre": names.get(ingrediente_id, f"Ingrediente {ingrediente_id}"),
                    }
                    for ingrediente_id in personalizacion
                ],
                "nota": line.nota,
                "subtotal": line_subtotal,
            }
        )
    subtotal = money(subtotal)

    owner = await uow.usuarios.get_by_id(pedido.usuario_id, incluir_eliminados=True)
    if owner is None:
        cliente = {"id": pedido.usuario_id, "nombre": "", "apellido": "", "email": ""}
    else:
        cliente = {
            "id": owner.id,
            "nombre": owner.nombre,
            "apellido": owner.apellido,
            "email": owner.email,
        }

    historial = await _serializar_historial(uow, pedido_id)
    pago = await uow.pagos.get_latest_by_pedido(pedido_id)
    return {
        "id": pedido.id,
        "estado_codigo": pedido.estado_codigo,
        "forma_pago_codigo": pedido.forma_pago_codigo,
        "notas": pedido.notas,
        "direccion_snapshot": pedido.direccion_snapshot,
        "cliente": cliente,
        "items": items,
        "historial": historial,
        "subtotal": subtotal,
        "costo_envio": pedido.costo_envio,
        "total": pedido.total,
        "pago": serialize_pago(pago) if pago is not None else None,
        "created_at": pedido.created_at,
        "updated_at": pedido.updated_at,
    }
