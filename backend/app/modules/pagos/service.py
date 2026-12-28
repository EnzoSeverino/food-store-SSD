from __future__ import annotations

import logging
from collections import defaultdict
from typing import Any, Literal
from uuid import uuid4

from sqlalchemy.exc import IntegrityError

from app.core.config import get_settings
from app.core.uow import UnitOfWork
from app.modules.pagos.gateway import (
    MercadoPagoGateway,
    MercadoPagoGatewayError,
    MercadoPagoNotConfiguredError,
    MercadoPagoOrderResult,
    MercadoPagoTimeoutError,
    get_mercadopago_gateway,
)
from app.modules.pagos.model import (
    ACTIVE_MP_STATUSES,
    TERMINAL_MP_STATUSES,
    Pago,
    WebhookEvent,
)
from app.modules.pagos.schemas import CrearPagoRequest, serialize_pago
from app.modules.pedidos.schemas import money
from app.modules.pedidos.service import avanzar_estado
from app.shared.auth import AuthenticatedUser
from app.shared.errors import (
    BadGatewayError,
    ConflictError,
    ForbiddenError,
    InputValidationError,
    NotFoundError,
)
from app.shared.models import utc_now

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


async def crear_pago(
    uow_factory,
    gateway: MercadoPagoGateway | None,
    *,
    actor: AuthenticatedUser,
    data: CrearPagoRequest,
) -> dict[str, Any]:
    if gateway is None:
        raise MercadoPagoNotConfiguredError()

    # UoW #1: validate eligibility, recheck stock, and pre-create the pending
    # attempt under row locks so concurrent submissions serialize and a racing
    # webhook can resolve the active attempt.
    try:
        async with uow_factory() as uow:
            pedido = await uow.pedidos.get_by_id_for_update(data.pedido_id)
            if pedido is None:
                raise NotFoundError(ORDER_NOT_FOUND)
            if pedido.usuario_id != actor.id:
                raise ForbiddenError("You can only pay for your own orders.")
            if pedido.estado_codigo != "PENDIENTE":
                raise ConflictError(
                    f"Order in state {pedido.estado_codigo} cannot be paid; only PENDIENTE orders are payable."
                )
            if pedido.forma_pago_codigo not in CARD_PAYMENT_METHODS:
                raise InputValidationError(
                    "Invalid payment method.",
                    errors=[
                        {
                            "field": "forma_pago_codigo",
                            "message": "Only TARJETA or MERCADOPAGO orders can be paid with card.",
                        }
                    ],
                )
            approved = await uow.pagos.get_approved_for_pedido(data.pedido_id)
            if approved is not None:
                raise ConflictError("An approved payment already exists for this order.")
            active = await uow.pagos.get_active_for_pedido(data.pedido_id)
            if active is not None:
                raise ConflictError("An active payment attempt already exists for this order.")

            await _validate_order_stock(uow, pedido.id)

            owner = await uow.usuarios.get_by_id(pedido.usuario_id, incluir_eliminados=True)
            pago = await uow.pagos.create(
                Pago(
                    pedido_id=pedido.id,
                    external_reference=str(pedido.id),
                    idempotency_key=str(uuid4()),
                    mp_status="pending",
                    monto=pedido.total,
                )
            )
            pago_id = pago.id
            pedido_id = pedido.id
            monto = pedido.total
            idempotency_key = pago.idempotency_key
            payer_email = owner.email if owner is not None else ""
    except IntegrityError:
        raise ConflictError("An active or approved payment already exists for this order.") from None

    # External call outside any database transaction.
    try:
        result = await gateway.crear_orden(
            pedido_id=pedido_id,
            monto=monto,
            idempotency_key=idempotency_key,
            card_token=data.card_token,
            payment_method_id=data.payment_method_id,
            installments=data.installments,
            issuer_id=data.issuer_id,
            payer_email=payer_email,
            payment_type_id=data.payment_type_id,
        )
    except MercadoPagoTimeoutError:
        async with uow_factory() as uow:
            attempt = await uow.pagos.get_for_update(pago_id)
            if attempt is not None and attempt.mp_status in ACTIVE_MP_STATUSES:
                await uow.pagos.update(
                    attempt,
                    {
                        "mp_status": "in_process",
                        "mp_status_detail": GATEWAY_TIMEOUT_DETAIL,
                    },
                )
        raise BadGatewayError(
            "The payment provider timed out; payment is pending reconciliation."
        ) from None
    except MercadoPagoGatewayError:
        async with uow_factory() as uow:
            rejected = await uow.pagos.get_for_update(pago_id)
            if rejected is not None and rejected.mp_status in ACTIVE_MP_STATUSES:
                await uow.pagos.update(
                    rejected,
                    {"mp_status": "rejected", "mp_status_detail": GATEWAY_ERROR_DETAIL},
                )
        raise BadGatewayError("The payment provider could not create the order.") from None

    detail = result.status_detail[:255] if result.status_detail else None
    mismatch_motivo: str | None = None

    # UoW #2: persist the gateway result monotonically on the locked attempt.
    async with uow_factory() as uow:
        pago = await uow.pagos.get_for_update(pago_id)
        if pago is None:
            raise NotFoundError(PAYMENT_NOT_FOUND)

        if result.status == "approved":
            if (
                result.external_reference is not None
                and result.external_reference.strip() != str(pago.pedido_id)
            ) or (result.monto is not None and money(result.monto) != money(pago.monto)):
                mismatch_motivo = "Gateway response amount or external_reference mismatch."
                logger.error(
                    "Mismatch on created payment for order %s (pago %s): ref=%r monto=%r expected_monto=%s",
                    pago.pedido_id,
                    pago.id,
                    result.external_reference,
                    result.monto,
                    pago.monto,
                )

        updates: dict[str, Any] = {}
        if pago.mp_status in TERMINAL_MP_STATUSES or not _can_transition_pago_status(
            pago.mp_status, result.status
        ):
            if pago.mp_payment_id is None and result.id:
                updates["mp_payment_id"] = result.id
        else:
            updates["mp_payment_id"] = result.id
            updates["mp_status"] = result.status
            updates["mp_status_detail"] = detail

        if mismatch_motivo is not None:
            updates["requiere_reembolso"] = True
            updates["incidencia_motivo"] = mismatch_motivo

        if updates:
            pago = await uow.pagos.update(pago, updates)

        final_status = pago.mp_status
        response = serialize_pago(pago)

    if final_status == "approved" and mismatch_motivo is None:
        confirmed = await confirmar_pedido_por_pago(
            pedido_id, pago_id=pago_id, uow_factory=uow_factory
        )
        if not confirmed:
            async with uow_factory() as uow:
                refreshed = await uow.pagos.get_by_id(pago_id)
                if refreshed is not None:
                    response = serialize_pago(refreshed)

    return response


async def crear_preferencia_pago(
    uow_factory,
    gateway: MercadoPagoGateway | None,
    *,
    actor: AuthenticatedUser,
    pedido_id: int,
) -> dict[str, Any]:
    if gateway is None:
        raise MercadoPagoNotConfiguredError()

    try:
        async with uow_factory() as uow:
            pedido = await uow.pedidos.get_by_id_for_update(pedido_id)
            if pedido is None:
                raise NotFoundError(ORDER_NOT_FOUND)
            if pedido.usuario_id != actor.id:
                raise ForbiddenError("You can only pay for your own orders.")
            if pedido.estado_codigo != "PENDIENTE":
                raise ConflictError(
                    f"Order in state {pedido.estado_codigo} cannot be paid; only PENDIENTE orders are payable."
                )
            if pedido.forma_pago_codigo != "MERCADOPAGO":
                raise InputValidationError(
                    "Invalid payment method.",
                    errors=[
                        {
                            "field": "forma_pago_codigo",
                            "message": "Only MERCADOPAGO orders can use Checkout Pro.",
                        }
                    ],
                )
            approved = await uow.pagos.get_approved_for_pedido(pedido_id)
            if approved is not None:
                raise ConflictError("An approved payment already exists for this order.")

            active = await uow.pagos.get_active_for_pedido(pedido_id, for_update=True)
            if active is not None:
                if (
                    active.mp_status_detail == CHECKOUT_PRO_PENDING_DETAIL
                    and active.mp_payment_id is None
                ):
                    pago = active
                else:
                    raise ConflictError("An active payment attempt already exists for this order.")
            else:
                await _validate_order_stock(uow, pedido.id)
                pago = await uow.pagos.create(
                    Pago(
                        pedido_id=pedido.id,
                        external_reference=str(pedido.id),
                        idempotency_key=str(uuid4()),
                        mp_status="pending",
                        mp_status_detail=CHECKOUT_PRO_PENDING_DETAIL,
                        monto=pedido.total,
                    )
                )

            lines = await uow.detalles_pedido.list_by_pedido(pedido.id)
            items = [
                {
                    "nombre_snapshot": line.nombre_snapshot,
                    "cantidad": line.cantidad,
                    "precio_snapshot": line.precio_snapshot,
                }
                for line in lines
            ]
            costo_envio = pedido.costo_envio
            owner = await uow.usuarios.get_by_id(pedido.usuario_id, incluir_eliminados=True)
            payer_email = owner.email if owner is not None else ""
            serialized_pago = serialize_pago(pago)
    except IntegrityError:
        raise ConflictError("An active or approved payment already exists for this order.") from None

    back_url = f"{get_settings().FRONTEND_URL.rstrip('/')}/pagar/{pedido_id}/resultado"
    try:
        preference = await gateway.crear_preferencia(
            pedido_id=pedido_id,
            items=items,
            costo_envio=costo_envio,
            payer_email=payer_email,
            back_url=back_url,
        )
    except MercadoPagoTimeoutError:
        raise BadGatewayError(
            "The payment provider timed out while creating the Checkout Pro preference."
        ) from None
    except MercadoPagoGatewayError:
        raise BadGatewayError(
            "The payment provider could not create the Checkout Pro preference."
        ) from None

    return {
        "pago": serialized_pago,
        "preference_id": preference.id,
        "init_point": preference.init_point,
        "sandbox_init_point": preference.sandbox_init_point,
    }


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

        # P0-04: validate external_reference matches stored pedido_id.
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

        # P0-04: validate exact amount before accepting approval.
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

        # P0-04 + Option 2A: monotonic transition guard (allow approved->cancelled only for refund/chargeback).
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


async def registrar_evento_webhook(
    uow: UnitOfWork,
    *,
    resource_id: str,
    notification_type: str | None,
    x_request_id: str | None,
    payload: dict[str, Any] | None,
    status: str = "pending",
    provider: str = "mercadopago",
) -> WebhookEvent:
    event = WebhookEvent(
        provider=provider,
        resource_id=resource_id[:128],
        notification_type=notification_type[:50] if notification_type else None,
        x_request_id=x_request_id[:128] if x_request_id else None,
        payload=payload,
        status=status,
        processed_at=utc_now() if status == "ignored" else None,
    )
    return await uow.webhook_events.create(event)


async def procesar_evento_webhook(
    event_id: int,
    *,
    gateway: MercadoPagoGateway | None = None,
    uow_factory=UnitOfWork,
) -> str:
    """Process a persisted webhook event durably and record its outcome."""
    async with uow_factory() as uow:
        event = await uow.webhook_events.get_for_update(event_id)
        if event is None:
            return "ignored"
        if event.status in ("processed", "ignored"):
            return event.status
        resource_id = event.resource_id
        notification_type = event.notification_type
        await uow.webhook_events.update(
            event,
            {
                "status": "processing",
                "attempts": event.attempts + 1,
            },
        )

    try:
        outcome = await _aplicar_notificacion_pago(
            resource_id,
            notification_type=notification_type,
            gateway=gateway,
            uow_factory=uow_factory,
        )
    except Exception as exc:
        logger.exception("Failed processing webhook event %s (%s)", event_id, resource_id)
        async with uow_factory() as uow:
            event = await uow.webhook_events.get_for_update(event_id)
            if event is not None:
                await uow.webhook_events.update(
                    event,
                    {
                        "status": "failed",
                        "last_error": str(exc)[:1000],
                    },
                )
        return "failed"

    async with uow_factory() as uow:
        event = await uow.webhook_events.get_for_update(event_id)
        if event is not None:
            await uow.webhook_events.update(
                event,
                {
                    "status": outcome,
                    "last_error": None,
                    "processed_at": utc_now(),
                },
            )
    return outcome


async def reprocesar_webhooks_pendientes(
    *,
    gateway: MercadoPagoGateway | None = None,
    uow_factory=UnitOfWork,
    max_attempts: int = 5,
    limit: int = 50,
) -> int:
    """Reprocess pending/failed webhook events that have remaining retry attempts."""
    async with uow_factory() as uow:
        events = await uow.webhook_events.list_retryable(max_attempts=max_attempts, limit=limit)
        event_ids = [event.id for event in events if event.id is not None]

    processed_count = 0
    for event_id in event_ids:
        outcome = await procesar_evento_webhook(
            event_id, gateway=gateway, uow_factory=uow_factory
        )
        if outcome in ("processed", "ignored"):
            processed_count += 1
    return processed_count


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
        if mp_payment_id is None or mp_status_detail == "checkout_pro_pending":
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
