from __future__ import annotations

import logging
from typing import Any
from uuid import uuid4

from sqlalchemy.exc import IntegrityError

from app.core.uow import UnitOfWork
from app.modules.pagos.gateway import (
    MercadoPagoGateway,
    MercadoPagoGatewayError,
    MercadoPagoNotConfiguredError,
    get_mercadopago_gateway,
)
from app.modules.pagos.model import Pago
from app.modules.pagos.schemas import CrearPagoRequest, serialize_pago
from app.modules.pedidos.service import avanzar_estado
from app.shared.auth import AuthenticatedUser
from app.shared.errors import (
    BadGatewayError,
    ConflictError,
    ForbiddenError,
    InputValidationError,
    NotFoundError,
)

logger = logging.getLogger(__name__)

ORDER_NOT_FOUND = "Order not found."
PAYMENT_NOT_FOUND = "Payment not found."
MANAGEMENT_ROLES = {"PEDIDOS", "ADMIN"}


async def confirmar_pedido_por_pago(pedido_id: int, *, uow_factory=UnitOfWork) -> bool:
    """Confirm a pending order through the SISTEMA FSM path in its own UoW.

    Any conflict (order no longer pending, insufficient stock) is logged and
    leaves the order, history and stock unchanged while the payment attempt
    stays as recorded by the caller.
    """
    try:
        async with uow_factory() as uow:
            pedido = await uow.pedidos.get_by_id_for_update(pedido_id)
            if pedido is None or pedido.estado_codigo != "PENDIENTE":
                return False
            await avanzar_estado(
                uow,
                pedido_id=pedido_id,
                nuevo_estado="CONFIRMADO",
                actor=None,
            )
    except ConflictError as exc:
        logger.warning("Could not confirm order %s after approved payment: %s", pedido_id, exc)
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

    # UoW #1: validate eligibility and pre-create the pending attempt under the
    # order row lock so concurrent submissions serialize and a racing webhook
    # can resolve the active attempt.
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
            if pedido.forma_pago_codigo != "MERCADOPAGO":
                raise InputValidationError(
                    "Invalid payment method.",
                    errors=[
                        {
                            "field": "forma_pago_codigo",
                            "message": "Only MERCADOPAGO orders can be paid with card.",
                        }
                    ],
                )
            active = await uow.pagos.get_active_for_pedido(data.pedido_id)
            if active is not None:
                raise ConflictError("An active payment attempt already exists for this order.")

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
            external_reference = pago.external_reference
    except IntegrityError:
        raise ConflictError("An active payment attempt already exists for this order.") from None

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
        )
    except MercadoPagoGatewayError:
        async with uow_factory() as uow:
            rejected = await uow.pagos.get_for_update(pago_id)
            if rejected is not None:
                await uow.pagos.update(
                    rejected,
                    {"mp_status": "rejected", "mp_status_detail": "gateway_error"},
                )
        raise BadGatewayError("The payment provider could not create the order.") from None

    detail = result.status_detail[:255] if result.status_detail else None

    # UoW #2: persist the gateway result on the locked attempt.
    async with uow_factory() as uow:
        pago = await uow.pagos.get_for_update(pago_id)
        if pago is None:
            raise NotFoundError(PAYMENT_NOT_FOUND)
        pago = await uow.pagos.update(
            pago,
            {
                "mp_payment_id": result.id,
                "mp_status": result.status,
                "mp_status_detail": detail,
            },
        )
        response = serialize_pago(pago)

    if result.status == "approved":
        await confirmar_pedido_por_pago(pedido_id, uow_factory=uow_factory)

    return response


async def procesar_notificacion_pago(
    resource_id: str,
    *,
    gateway: MercadoPagoGateway | None = None,
    uow_factory=UnitOfWork,
) -> None:
    """Resolve the real MercadoPago order and apply its status to the stored attempt.

    The notification payload is never trusted for status: the gateway lookup is
    the source of truth. Attempt resolution uses the MercadoPago order id first
    and falls back to the active attempt of the order referenced by
    ``external_reference`` (covering the race before ``mp_payment_id`` is
    persisted). Duplicate deliveries are idempotent through the locked attempt
    state and the SISTEMA confirmation path.
    """
    if gateway is None:
        try:
            gateway = get_mercadopago_gateway()
        except MercadoPagoNotConfiguredError:
            logger.warning("MercadoPago gateway is not configured; ignoring notification %s", resource_id)
            return

    try:
        result = await gateway.obtener_orden(resource_id)
    except MercadoPagoGatewayError:
        logger.warning("Could not retrieve MercadoPago order %s", resource_id, exc_info=True)
        return
    if result is None:
        return

    detail = result.status_detail[:255] if result.status_detail else None
    should_confirm = False

    async with uow_factory() as uow:
        pago = await uow.pagos.get_by_mp_payment_id_for_update(result.id)
        if pago is None and result.external_reference:
            reference = result.external_reference.strip()
            if reference.isdigit():
                pedido_id = int(reference)
                if 0 < pedido_id <= 2**63 - 1:
                    pedido = await uow.pedidos.get_by_id_for_update(pedido_id)
                    if pedido is not None:
                        active = await uow.pagos.get_active_for_pedido(pedido_id, for_update=True)
                        if active is not None and active.mp_payment_id in (None, result.id):
                            pago = active
        if pago is None:
            return

        unchanged = (
            pago.mp_payment_id == result.id
            and pago.mp_status == result.status
            and pago.mp_status_detail == detail
        )
        if not unchanged:
            pago = await uow.pagos.update(
                pago,
                {
                    "mp_payment_id": result.id,
                    "mp_status": result.status,
                    "mp_status_detail": detail,
                },
            )

        if result.status == "approved":
            latest = await uow.pagos.get_latest_by_pedido(pago.pedido_id)
            should_confirm = latest is not None and latest.id == pago.id
        pedido_id = pago.pedido_id

    if result.status == "approved" and should_confirm:
        await confirmar_pedido_por_pago(pedido_id, uow_factory=uow_factory)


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
