from __future__ import annotations

import asyncio
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Any, Protocol

from mercadopago import SDK
from mercadopago.config import RequestOptions

from app.core.config import get_settings
from app.shared.errors import AppError

_STATUS_MAP = {
    "processed": "approved",
    "failed": "rejected",
    "canceled": "cancelled",
    "cancelled": "cancelled",
    "expired": "cancelled",
    "pending": "pending",
    "action_required": "in_process",
    "in_process": "in_process",
}


class MercadoPagoGatewayError(Exception):
    """Raised when the MercadoPago Orders API call fails or returns an unusable response."""


class MercadoPagoNotConfiguredError(AppError):
    status = 503
    title = "Service Unavailable"
    type_slug = "service-unavailable"
    detail = "MercadoPago is not configured."


@dataclass(frozen=True)
class MercadoPagoOrderResult:
    id: str
    status: str
    status_detail: str | None
    external_reference: str | None
    monto: Decimal | None


class MercadoPagoGateway(Protocol):
    async def crear_orden(
        self,
        *,
        pedido_id: int,
        monto: Decimal,
        idempotency_key: str,
        card_token: str,
        payment_method_id: str,
        installments: int,
        issuer_id: str | None,
        payer_email: str,
    ) -> MercadoPagoOrderResult: ...

    async def obtener_orden(self, order_id: str) -> MercadoPagoOrderResult | None: ...


def normalize_mp_status(raw_status: str | None) -> str:
    """Map Orders API statuses to the canonical payment status vocabulary."""
    if not raw_status:
        return "pending"
    return _STATUS_MAP.get(str(raw_status).strip().lower(), "pending")


def _format_amount(monto: Decimal) -> str:
    return f"{Decimal(monto).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP):.2f}"


def _parse_amount(value: Any) -> Decimal | None:
    if value is None:
        return None
    try:
        return Decimal(str(value))
    except (InvalidOperation, ValueError):
        return None


def _extract_status_detail(body: dict[str, Any]) -> str | None:
    detail = body.get("status_detail")
    if detail:
        return str(detail)
    transactions = body.get("transactions")
    if isinstance(transactions, dict):
        payments = transactions.get("payments")
        if isinstance(payments, list):
            for payment in payments:
                if isinstance(payment, dict) and payment.get("status_detail"):
                    return str(payment["status_detail"])
    return None


class MercadoPagoSdkGateway:
    def __init__(self, access_token: str, notification_url: str | None = None):
        self._access_token = access_token
        self._notification_url = notification_url
        self._sdk = SDK(access_token)

    def _build_order_payload(
        self,
        *,
        pedido_id: int,
        monto: Decimal,
        card_token: str,
        payment_method_id: str,
        installments: int,
        issuer_id: str | None,
        payer_email: str,
    ) -> dict[str, Any]:
        amount = _format_amount(monto)
        payment_method: dict[str, Any] = {
            "id": payment_method_id,
            "type": "credit_card",
            "token": card_token,
            "installments": installments,
        }
        if issuer_id:
            payment_method["issuer_id"] = issuer_id
        payload: dict[str, Any] = {
            "type": "online",
            "total_amount": amount,
            "external_reference": str(pedido_id),
            "payer": {"email": payer_email},
            "transactions": {
                "payments": [
                    {
                        "amount": amount,
                        "payment_method": payment_method,
                    }
                ]
            },
        }
        if self._notification_url:
            payload["notification_url"] = self._notification_url
        return payload

    def _parse_order(self, raw: Any, *, not_found_as_none: bool = False) -> MercadoPagoOrderResult | None:
        if not isinstance(raw, dict):
            raise MercadoPagoGatewayError("Unexpected MercadoPago response shape.")
        status_code = raw.get("status")
        body = raw.get("response")
        if not_found_as_none and status_code == 404:
            return None
        if status_code is not None and not (200 <= int(status_code) < 300):
            raise MercadoPagoGatewayError(f"MercadoPago responded with status {status_code}.")
        if not isinstance(body, dict):
            raise MercadoPagoGatewayError("MercadoPago response body is not an object.")
        order_id = body.get("id")
        if not order_id:
            raise MercadoPagoGatewayError("MercadoPago response is missing the order id.")
        return MercadoPagoOrderResult(
            id=str(order_id),
            status=normalize_mp_status(body.get("status")),
            status_detail=_extract_status_detail(body),
            external_reference=(
                str(body["external_reference"]) if body.get("external_reference") is not None else None
            ),
            monto=_parse_amount(body.get("total_amount")),
        )

    def _crear_orden_sync(
        self,
        payload: dict[str, Any],
        idempotency_key: str,
    ) -> MercadoPagoOrderResult:
        request_options = RequestOptions(
            access_token=self._access_token,
            custom_headers={"x-idempotency-key": idempotency_key},
        )
        raw = self._sdk.order().create(payload, request_options)
        result = self._parse_order(raw)
        assert result is not None
        return result

    def _obtener_orden_sync(self, order_id: str) -> MercadoPagoOrderResult | None:
        raw = self._sdk.order().get(order_id)
        return self._parse_order(raw, not_found_as_none=True)

    async def crear_orden(
        self,
        *,
        pedido_id: int,
        monto: Decimal,
        idempotency_key: str,
        card_token: str,
        payment_method_id: str,
        installments: int,
        issuer_id: str | None,
        payer_email: str,
    ) -> MercadoPagoOrderResult:
        payload = self._build_order_payload(
            pedido_id=pedido_id,
            monto=monto,
            card_token=card_token,
            payment_method_id=payment_method_id,
            installments=installments,
            issuer_id=issuer_id,
            payer_email=payer_email,
        )
        try:
            return await asyncio.to_thread(self._crear_orden_sync, payload, idempotency_key)
        except MercadoPagoGatewayError:
            raise
        except Exception as exc:
            raise MercadoPagoGatewayError("Could not create the MercadoPago order.") from exc

    async def obtener_orden(self, order_id: str) -> MercadoPagoOrderResult | None:
        try:
            return await asyncio.to_thread(self._obtener_orden_sync, order_id)
        except MercadoPagoGatewayError:
            raise
        except Exception as exc:
            raise MercadoPagoGatewayError("Could not retrieve the MercadoPago order.") from exc


def get_mercadopago_gateway() -> MercadoPagoGateway:
    settings = get_settings()
    access_token = settings.MP_ACCESS_TOKEN.strip()
    if not access_token:
        raise MercadoPagoNotConfiguredError()
    notification_url = settings.MP_NOTIFICATION_URL.strip() or None
    return MercadoPagoSdkGateway(access_token, notification_url=notification_url)
