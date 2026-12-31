from __future__ import annotations

from typing import Any
from uuid import uuid4

from sqlalchemy.exc import IntegrityError

from app.core.config import get_settings
from app.modules.pagos.gateway import (
    MercadoPagoGateway,
    MercadoPagoGatewayError,
    MercadoPagoNotConfiguredError,
    MercadoPagoTimeoutError,
)
from app.modules.pagos.model import Pago
from app.modules.pagos.schemas import serialize_pago
from app.modules.pagos.services.reconciliation import (
    CHECKOUT_PRO_PENDING_DETAIL,
    ORDER_NOT_FOUND,
    _validate_order_stock,
)
from app.shared.auth import AuthenticatedUser
from app.shared.errors import (
    BadGatewayError,
    ConflictError,
    ForbiddenError,
    InputValidationError,
    NotFoundError,
)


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
