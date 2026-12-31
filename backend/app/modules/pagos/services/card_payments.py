from __future__ import annotations

import logging
from typing import Any
from uuid import uuid4

from sqlalchemy.exc import IntegrityError

from app.modules.pagos.gateway import (
    MercadoPagoGateway,
    MercadoPagoGatewayError,
    MercadoPagoNotConfiguredError,
    MercadoPagoTimeoutError,
)
from app.modules.pagos.model import ACTIVE_MP_STATUSES, TERMINAL_MP_STATUSES, Pago
from app.modules.pagos.schemas import CrearPagoRequest, serialize_pago
from app.modules.pagos.services.reconciliation import (
    CARD_PAYMENT_METHODS,
    GATEWAY_ERROR_DETAIL,
    GATEWAY_TIMEOUT_DETAIL,
    ORDER_NOT_FOUND,
    PAYMENT_NOT_FOUND,
    _can_transition_pago_status,
    _validate_order_stock,
    confirmar_pedido_por_pago,
)
from app.shared.auth import AuthenticatedUser
from app.shared.errors import (
    BadGatewayError,
    ConflictError,
    ForbiddenError,
    InputValidationError,
    NotFoundError,
)
from app.shared.money import money

logger = logging.getLogger(__name__)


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
