from __future__ import annotations

from app.core.uow import UnitOfWork
from app.modules.pedidos.fsm import (
    ONLINE_PAYMENT_METHODS,
    TRANSICION_SISTEMA,
    es_terminal,
    es_transicion_valida,
    roles_permitidos,
)
from app.modules.pedidos.model import HistorialEstadoPedido
from app.modules.pedidos.services.common import (
    MANAGEMENT_ROLES,
    ORDER_NOT_FOUND,
    _adjust_order_stock,
    _normalize_estado,
    _normalize_optional,
)
from app.shared.auth import AuthenticatedUser
from app.shared.errors import ConflictError, ForbiddenError, InputValidationError, NotFoundError


async def avanzar_estado(
    uow: UnitOfWork,
    *,
    pedido_id: int,
    nuevo_estado: str,
    actor: AuthenticatedUser | None,
    motivo: str | None = None,
) -> dict:
    """Advance or cancel an order through the explicit FSM.

    ``actor=None`` is the SISTEMA path, restricted to PENDIENTE -> CONFIRMADO
    and recorded with ``usuario_id = NULL``. No commits happen here: the caller
    owns the Unit of Work transaction, so any failure rolls back state, history
    and stock together.
    """
    pedido = await uow.pedidos.get_by_id_for_update(pedido_id)
    if pedido is None:
        raise NotFoundError(ORDER_NOT_FOUND)

    estado_actual = pedido.estado_codigo
    objetivo = _normalize_estado(nuevo_estado)
    motivo_normalizado = _normalize_optional(motivo)

    if actor is None:
        if (estado_actual, objetivo) != TRANSICION_SISTEMA:
            raise ConflictError(
                f"The system can only confirm pending orders; cannot move {estado_actual} to {objetivo}."
            )
    else:
        # Enforce role and ownership BEFORE inspecting or revealing estado_actual.
        actor_roles = set(actor.roles or [])
        if not actor_roles.intersection({"CLIENT", "PEDIDOS", "ADMIN"}):
            raise ForbiddenError("Insufficient role for this order transition.")
        if not actor_roles.intersection(MANAGEMENT_ROLES) and pedido.usuario_id != actor.id:
            raise ForbiddenError("Clients can only operate on their own orders.")

        if not es_transicion_valida(estado_actual, objetivo):
            if es_terminal(estado_actual):
                raise ConflictError(f"Order in terminal state {estado_actual} cannot change state.")
            raise ConflictError(f"Cannot transition order from {estado_actual} to {objetivo}.")

        if (estado_actual, objetivo) == TRANSICION_SISTEMA:
            if pedido.forma_pago_codigo in ONLINE_PAYMENT_METHODS:
                raise ConflictError(
                    "Orders with online payment can only be confirmed by the payment system."
                )
            allowed_roles = roles_permitidos(
                estado_actual, objetivo, forma_pago_codigo=pedido.forma_pago_codigo
            )
            if not allowed_roles.intersection(actor_roles):
                raise ForbiddenError("Insufficient role for this order transition.")
        else:
            allowed_roles = roles_permitidos(
                estado_actual, objetivo, forma_pago_codigo=pedido.forma_pago_codigo
            )
            if not allowed_roles.intersection(actor_roles):
                raise ForbiddenError("Insufficient role for this order transition.")

        if objetivo == "CANCELADO" and not motivo_normalizado:
            raise InputValidationError(
                "A motive is required to cancel an order.",
                errors=[{"field": "motivo", "message": "Cancellation motive is required."}],
            )

    if estado_actual == "PENDIENTE" and objetivo == "CONFIRMADO":
        await _adjust_order_stock(uow, pedido_id, sign=-1)
    elif objetivo == "CANCELADO" and estado_actual in {"CONFIRMADO", "EN_PREP"}:
        await _adjust_order_stock(uow, pedido_id, sign=+1)

    pedido = await uow.pedidos.update(pedido, {"estado_codigo": objetivo})
    await uow.historial_estados_pedido.create(
        HistorialEstadoPedido(
            pedido_id=pedido_id,
            estado_desde=estado_actual,
            estado_nuevo=objetivo,
            usuario_id=actor.id if actor is not None else None,
            motivo=motivo_normalizado,
        )
    )

    return {
        "id": pedido.id,
        "estado_codigo": pedido.estado_codigo,
        "total": pedido.total,
        "created_at": pedido.created_at,
        "updated_at": pedido.updated_at,
    }
