from __future__ import annotations

from datetime import datetime
from decimal import ROUND_HALF_UP, Decimal
from typing import Any, Literal

from pydantic import Field, field_serializer

from app.modules.pagos.model import Pago
from app.shared.schemas import BaseSchema, StrictIntField

PagoStatus = Literal["pending", "in_process", "approved", "rejected", "cancelled"]
PaymentTypeId = Literal["credit_card", "debit_card", "prepaid_card"]


def serialize_monto(value: Decimal) -> float:
    return float(value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


class CrearPagoRequest(BaseSchema):
    pedido_id: StrictIntField = Field(gt=0)
    card_token: str = Field(min_length=1, max_length=512)
    payment_method_id: str = Field(min_length=1, max_length=50)
    payment_type_id: PaymentTypeId = "credit_card"
    installments: StrictIntField = Field(default=1, ge=1, le=36)
    issuer_id: str | None = Field(default=None, max_length=50)


class CrearPreferenciaRequest(BaseSchema):
    pedido_id: StrictIntField = Field(gt=0)


class PagoRead(BaseSchema):
    id: int
    pedido_id: int
    mp_payment_id: str | None
    mp_status: PagoStatus
    mp_status_detail: str | None
    external_reference: str
    monto: Decimal
    requiere_reembolso: bool = False
    incidencia_motivo: str | None = None
    created_at: datetime
    updated_at: datetime

    @field_serializer("monto")
    def serialize_monto(self, value: Decimal) -> float:
        return serialize_monto(value)


class PreferenciaPagoResponse(BaseSchema):
    pago: PagoRead
    preference_id: str
    init_point: str
    sandbox_init_point: str | None = None


PagoResponse = PagoRead


def serialize_pago(pago: Pago) -> dict[str, Any]:
    return {
        "id": pago.id,
        "pedido_id": pago.pedido_id,
        "mp_payment_id": pago.mp_payment_id,
        "mp_status": pago.mp_status,
        "mp_status_detail": pago.mp_status_detail,
        "external_reference": pago.external_reference,
        "monto": pago.monto,
        "requiere_reembolso": bool(pago.requiere_reembolso),
        "incidencia_motivo": pago.incidencia_motivo,
        "created_at": pago.created_at,
        "updated_at": pago.updated_at,
    }
