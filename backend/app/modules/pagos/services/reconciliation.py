from __future__ import annotations

import logging
from collections import defaultdict
from typing import Any, Literal

from app.core.uow import UnitOfWork
from app.modules.pagos.gateway import (
    MercadoPagoGateway,
    MercadoPagoGatewayError,
    MercadoPagoNotConfiguredError,
    MercadoPagoOrderResult,
    MercadoPagoTimeoutError,
    get_mercadopago_gateway,
)
from app.modules.pagos.model import ACTIVE_MP_STATUSES
from app.modules.pagos.schemas import serialize_pago
from app.modules.pedidos.service import avanzar_estado
from app.shared.auth import AuthenticatedUser
from app.shared.errors import BadGatewayError, ConflictError, ForbiddenError, NotFoundError
from app.shared.money import money

logger = logging.getLogger(__name__)

ORDER_NOT_FOUND = "Order not found."
PAYMENT_NOT_FOUND = "Payment not found."
MANAGEMENT_ROLES = {"PEDIDOS", "ADMIN"}
ALREADY_CONFIRMED_ORDER_STATES = frozenset({"CONFIRMADO", "EN_PREP", "EN_CAMINO", "ENTREGADO"})
_REFUND_REASONS = frozenset({"refunded", "charged_back"})
GATEWAY_TIMEOUT_DETAIL = "gateway_timeout_pending_reconciliation"
GATEWAY_ERROR_DETAIL = "gateway_error"
CHECKOUT_PRO_PENDING_DETAIL = "checkout_pro_pending"
CARD_PAYMENT_METHODS = frozenset({"TARJETA", "MERCADOPAGO"})


def _is_refund_or_chargeback(result: MercadoPagoOrderResult, detail: str | None) -> bool:
    if result.status != "cancelled":
        return False
    if result.raw_status and result.raw_status.strip().lower() in _REFUND_REASONS:
        return True
    if detail:
        prefix = detail.split(":", 1)[0].strip().lower()
        return prefix in _REFUND_REASONS
    return False


def _can_transition_pago_status(
    current: str,
    target: str,
    *,
    allow_approved_refund: bool = False,
) -> bool:
    if current == target:
        return True
    if current == "approved":
        return target == "cancelled" and allow_approved_refund
    if current in ("rejected", "cancelled"):
        return False
    if current == "in_process" and target == "pending":
        return False
    return True


async def _validate_order_stock(uow: UnitOfWork, pedido_id: int) -> None:
    """Revalidate order stock under product row locks before contacting MercadoPago."""
    lines = await uow.detalles_pedido.list_by_pedido(pedido_id)
    if not lines:
        return
    quantities: dict[int, int] = defaultdict(int)
    for line in lines:
        quantities[line.producto_id] += line.cantidad
    products = await uow.productos.lock_by_ids(list(quantities))
    products_by_id = {producto.id: producto for producto in products}
    for producto_id in sorted(quantities):
        required = quantities[producto_id]
        producto = products_by_id.get(producto_id)
        if producto is None:
            raise ConflictError(
                f'Insufficient stock for "Product {producto_id}": required {required}, available 0.'
            )
        if producto.stock_cantidad < required:
            raise ConflictError(
                f'Insufficient stock for "{producto.nombre}": required {required}, '
                f"available {producto.stock_cantidad}."
            )


async def _mark_pago_incidence(
    pago_id: int,
    motivo: str,
    *,
    uow_factory=UnitOfWork,
) -> None:
    async with uow_factory() as uow:
        pago = await uow.pagos.get_for_update(pago_id)
        if pago is None:
            return
        await uow.pagos.update(
            pago,
            {
                "requiere_reembolso": True,
                "incidencia_motivo": motivo[:255],
            },
        )


async def confirmar_pedido_por_pago(
    pedido_id: int,
    *,
    pago_id: int | None = None,
    uow_factory=UnitOfWork,
) -> bool:
    """Confirm a pending order through the SISTEMA FSM path in its own UoW.

    If the order cannot be confirmed after payment approval (e.g., it is no
    longer pending or stock is insufficient), records a refund-required
    incidence on the payment attempt while leaving order, history and stock
    unchanged.
    """
    motivo: str | None = None
    try:
        async with uow_factory() as uow:
            pedido = await uow.pedidos.get_by_id_for_update(pedido_id)
            if pedido is None:
                motivo = ORDER_NOT_FOUND
            elif pedido.estado_codigo in ALREADY_CONFIRMED_ORDER_STATES:
                return True
            elif pedido.estado_codigo != "PENDIENTE":
                motivo = f"Order is in state {pedido.estado_codigo}."
            else:
                await avanzar_estado(
                    uow,
                    pedido_id=pedido_id,
                    nuevo_estado="CONFIRMADO",
                    actor=None,
                )
    except ConflictError as exc:
        motivo = str(exc)

    if motivo is not None:
        logger.error("Could not confirm order %s after approved payment: %s", pedido_id, motivo)
        if pago_id is not None:
            await _mark_pago_incidence(pago_id, motivo, uow_factory=uow_factory)
        return False
    return True


async def _aplicar_resultado_pago(
    result: MercadoPagoOrderResult,
    *,
    uow_factory=UnitOfWork,
) -> Literal["processed", "ignored"]:
    detail = result.status_detail[:255] if result.status_detail else None
    should_confirm = False
    pago_id: int | None = None
    pedido_id: int | None = None

    async with uow_factory() as uow:
        # Lock the parent order row first so concurrent webhook + sync calls serialize cleanly.
        ref_pedido_id: int | None = None
        locked_pedido = None
        if result.external_reference:
            reference = result.external_reference.strip()
            if reference.isdigit():
                candidate_id = int(reference)
                if 0 < candidate_id <= 2**63 - 1:
                    ref_pedido_id = candidate_id
                    locked_pedido = await uow.pedidos.get_by_id_for_update(candidate_id)

        pago = await uow.pagos.get_by_mp_payment_id_for_update(result.id)
        if pago is None and locked_pedido is not None and ref_pedido_id is not None:
            active = await uow.pagos.get_active_for_pedido(ref_pedido_id, for_update=True)
            if active is not None and active.mp_payment_id in (None, result.id):
                pago = active
        if pago is None:
            return "ignored"

        # Validate external_reference matches stored pedido_id.
        if (
            result.external_reference is None
            or result.external_reference.strip() != str(pago.pedido_id)
        ):
            logger.warning(
                "Ignoring MercadoPago order %s: external_reference %r does not match pedido %s",
                result.id,
                result.external_reference,
                pago.pedido_id,
            )
            return "ignored"

        # Validate exact amount before accepting approval.
        if result.status == "approved" and (
            result.monto is None or money(result.monto) != money(pago.monto)
        ):
            logger.error(
                "Ignoring approved MercadoPago order %s: monto %r does not match pago %s (%s)",
                result.id,
                result.monto,
                pago.id,
                pago.monto,
            )
            return "ignored"

        # Monotonic transition guard (allow approved->cancelled only for refund/chargeback).
        allow_refund = _is_refund_or_chargeback(result, detail)
        if not _can_transition_pago_status(
            pago.mp_status, result.status, allow_approved_refund=allow_refund
        ):
            logger.warning(
                "Ignoring non-monotonic transition %s -> %s for pago %s (order %s)",
                pago.mp_status,
                result.status,
                pago.id,
                result.id,
            )
            return "ignored"

        was_approved = pago.mp_status == "approved"
        unchanged = (
            pago.mp_payment_id == result.id
            and pago.mp_status == result.status
            and pago.mp_status_detail == detail
        )
        if not unchanged:
            updates: dict[str, Any] = {
                "mp_payment_id": result.id,
                "mp_status": result.status,
                "mp_status_detail": detail,
            }
            if was_approved and result.status == "cancelled" and allow_refund:
                updates["requiere_reembolso"] = False
            pago = await uow.pagos.update(pago, updates)

        if result.status == "approved":
            latest = await uow.pagos.get_latest_by_pedido(pago.pedido_id)
            should_confirm = latest is not None and latest.id == pago.id
        pago_id = pago.id
        pedido_id = pago.pedido_id

    if result.status == "approved" and should_confirm and pedido_id is not None:
        await confirmar_pedido_por_pago(pedido_id, pago_id=pago_id, uow_factory=uow_factory)
    return "processed"


async def _aplicar_notificacion_pago(
    resource_id: str,
    *,
    notification_type: str | None = None,
    gateway: MercadoPagoGateway | None = None,
    uow_factory=UnitOfWork,
) -> Literal["processed", "ignored"]:
    if gateway is None:
        gateway = get_mercadopago_gateway()

    normalized_type = notification_type.strip().lower() if notification_type else None
    if normalized_type == "payment":
        result = await gateway.obtener_pago(resource_id)
    elif normalized_type == "order":
        result = await gateway.obtener_orden(resource_id)
    else:
        result = await gateway.obtener_orden(resource_id)
        if result is None and hasattr(gateway, "obtener_pago"):
            result = await gateway.obtener_pago(resource_id)
    if result is None:
        return "ignored"

    return await _aplicar_resultado_pago(result, uow_factory=uow_factory)


async def procesar_notificacion_pago(
    resource_id: str,
    *,
    gateway: MercadoPagoGateway | None = None,
    uow_factory=UnitOfWork,
) -> None:
    """Resolve the real MercadoPago order and apply its status to the stored attempt.

    The notification payload is never trusted for status: the gateway lookup is
    the source of truth.
    """
    try:
        await _aplicar_notificacion_pago(
            resource_id, gateway=gateway, uow_factory=uow_factory
        )
    except MercadoPagoNotConfiguredError:
        logger.warning(
            "MercadoPago gateway is not configured; ignoring notification %s", resource_id
        )
    except MercadoPagoGatewayError:
        logger.warning("Could not retrieve MercadoPago order %s", resource_id, exc_info=True)


async def obtener_pago(uow: UnitOfWork, pedido_id: int, actor: AuthenticatedUser) -> dict[str, Any]:
    pedido = await uow.pedidos.get_by_id(pedido_id)
    if pedido is None:
        raise NotFoundError(ORDER_NOT_FOUND)

    actor_roles = set(actor.roles or [])
    if not actor_roles.intersection(MANAGEMENT_ROLES):
        if "CLIENT" not in actor_roles or pedido.usuario_id != actor.id:
            raise ForbiddenError("You do not have permission to view this payment.")

    pago = await uow.pagos.get_latest_by_pedido(pedido_id)
    if pago is None:
        raise NotFoundError(PAYMENT_NOT_FOUND)
    return serialize_pago(pago)


async def sincronizar_pago(
    uow_factory,
    gateway: MercadoPagoGateway,
    *,
    pedido_id: int,
    actor: AuthenticatedUser,
) -> dict[str, Any]:
    """Reconcile an active payment attempt directly against MercadoPago."""
    async with uow_factory(readonly=True) as uow:
        pedido = await uow.pedidos.get_by_id(pedido_id)
        if pedido is None:
            raise NotFoundError(ORDER_NOT_FOUND)

        actor_roles = set(actor.roles or [])
        if not actor_roles.intersection(MANAGEMENT_ROLES):
            if "CLIENT" not in actor_roles or pedido.usuario_id != actor.id:
                raise ForbiddenError("You do not have permission to sync this payment.")

        pago = await uow.pagos.get_latest_by_pedido(pedido_id)
        if pago is None:
            raise NotFoundError(PAYMENT_NOT_FOUND)

        if pago.mp_status not in ACTIVE_MP_STATUSES:
            return serialize_pago(pago)

        mp_payment_id = pago.mp_payment_id
        mp_status_detail = pago.mp_status_detail

    try:
        if mp_payment_id is None or mp_status_detail == CHECKOUT_PRO_PENDING_DETAIL:
            result = await gateway.buscar_ultimo_pago_por_referencia(str(pedido_id))
        else:
            result = await gateway.obtener_orden(mp_payment_id)
            if result is None:
                result = await gateway.obtener_pago(mp_payment_id)
    except MercadoPagoTimeoutError:
        raise BadGatewayError(
            "The payment provider timed out while synchronizing the payment status."
        ) from None
    except MercadoPagoGatewayError:
        raise BadGatewayError(
            "The payment provider could not synchronize the payment status."
        ) from None

    if result is not None:
        await _aplicar_resultado_pago(result, uow_factory=uow_factory)

    async with uow_factory(readonly=True) as uow:
        refreshed = await uow.pagos.get_latest_by_pedido(pedido_id)
        if refreshed is None:
            raise NotFoundError(PAYMENT_NOT_FOUND)
        return serialize_pago(refreshed)
