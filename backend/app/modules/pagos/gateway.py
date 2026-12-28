from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from typing import Any, Protocol
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from mercadopago import SDK
from mercadopago.config import RequestOptions

from app.core.config import get_settings
from app.shared.errors import AppError

logger = logging.getLogger(__name__)

try:
    from requests.exceptions import ConnectionError as RequestsConnectionError
    from requests.exceptions import Timeout as RequestsTimeout
except ImportError:  # pragma: no cover - requests is a transitive dep of mercadopago
    RequestsConnectionError = ()  # type: ignore[assignment,misc]
    RequestsTimeout = ()  # type: ignore[assignment,misc]

_TIMEOUT_EXCEPTIONS: tuple[type[BaseException], ...] = tuple(
    exc
    for exc in (TimeoutError, ConnectionError, OSError, RequestsTimeout, RequestsConnectionError)
    if isinstance(exc, type)
)

_STATUS_MAP = {
    "processed": "approved",
    "approved": "approved",
    "failed": "rejected",
    "rejected": "rejected",
    "canceled": "cancelled",
    "cancelled": "cancelled",
    "expired": "cancelled",
    "refunded": "cancelled",
    "charged_back": "cancelled",
    "pending": "pending",
    "action_required": "in_process",
    "in_process": "in_process",
}
_REFUND_RAW_STATUSES = frozenset({"refunded", "charged_back"})
_UNCERTAIN_HTTP_STATUSES = frozenset({408, 504})


class MercadoPagoGatewayError(Exception):
    """Raised when the MercadoPago Orders API call fails or returns an unusable response."""


class MercadoPagoTimeoutError(MercadoPagoGatewayError):
    """Raised when the MercadoPago call timed out or failed ambiguously over the network."""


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
    raw_status: str | None = None


@dataclass(frozen=True)
class MercadoPagoPreferenceResult:
    id: str
    init_point: str
    sandbox_init_point: str | None = None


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
        payment_type_id: str = "credit_card",
    ) -> MercadoPagoOrderResult: ...

    async def obtener_orden(self, order_id: str) -> MercadoPagoOrderResult | None: ...

    async def crear_preferencia(
        self,
        *,
        pedido_id: int,
        items: list[dict[str, Any]],
        costo_envio: Decimal,
        payer_email: str,
        back_url: str,
    ) -> MercadoPagoPreferenceResult: ...

    async def obtener_pago(self, payment_id: str) -> MercadoPagoOrderResult | None: ...

    async def buscar_ultimo_pago_por_referencia(
        self, external_reference: str
    ) -> MercadoPagoOrderResult | None: ...


def _with_source_news_webhooks(url: str) -> str:
    parts = urlsplit(url)
    query_params = parse_qsl(parts.query, keep_blank_values=True)
    if any(key.lower() == "source_news" for key, _ in query_params):
        return url
    query_params.append(("source_news", "webhooks"))
    return urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(query_params), parts.fragment))


def normalize_mp_status(raw_status: str | None) -> str:
    """Map Orders API statuses to the canonical payment status vocabulary."""
    if raw_status is None:
        raise MercadoPagoGatewayError("MercadoPago response is missing the order status.")
    normalized_key = str(raw_status).strip().lower()
    if not normalized_key or normalized_key not in _STATUS_MAP:
        raise MercadoPagoGatewayError(f"Unsupported MercadoPago order status: {raw_status!r}")
    return _STATUS_MAP[normalized_key]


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
    transactions = body.get("transactions")
    if isinstance(transactions, dict):
        payments = transactions.get("payments")
        if isinstance(payments, list):
            for payment in payments:
                if isinstance(payment, dict) and payment.get("status_detail"):
                    return str(payment["status_detail"])
    detail = body.get("status_detail")
    if detail:
        return str(detail)
    return None


def _preserve_refund_detail(raw_status: str, detail: str | None) -> str | None:
    if raw_status not in _REFUND_RAW_STATUSES:
        return detail
    if not detail:
        return raw_status
    if detail.strip().lower().startswith(raw_status):
        return detail
    return f"{raw_status}:{detail}"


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
        payment_type_id: str = "credit_card",
    ) -> dict[str, Any]:
        amount = _format_amount(monto)
        del issuer_id  # Orders API v1 rejects issuer_id inside payment_method.
        payment_method: dict[str, Any] = {
            "id": payment_method_id,
            "type": payment_type_id,
            "token": card_token,
            "installments": installments,
        }
        return {
            "type": "online",
            "processing_mode": "automatic",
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

    def _parse_order(self, raw: Any, *, not_found_as_none: bool = False) -> MercadoPagoOrderResult | None:
        if not isinstance(raw, dict):
            raise MercadoPagoGatewayError("Unexpected MercadoPago response shape.")
        status_code = raw.get("status")
        body = raw.get("response")
        if not_found_as_none and status_code == 404:
            return None
        if status_code is not None:
            code_int = int(status_code)
            if code_int == 402 and isinstance(body, dict) and isinstance(body.get("data"), dict):
                body = body["data"]
            elif code_int in _UNCERTAIN_HTTP_STATUSES:
                logger.warning("MercadoPago Orders API timeout status=%s", code_int)
                raise MercadoPagoTimeoutError(f"MercadoPago timed out with status {code_int}.")
            elif not (200 <= code_int < 300):
                errors = body.get("errors") if isinstance(body, dict) else body
                logger.warning("MercadoPago Orders API error status=%s errors=%s", code_int, errors)
                raise MercadoPagoGatewayError(f"MercadoPago responded with status {code_int}.")
        if not isinstance(body, dict):
            raise MercadoPagoGatewayError("MercadoPago response body is not an object.")
        order_id = body.get("id")
        if not order_id:
            raise MercadoPagoGatewayError("MercadoPago response is missing the order id.")
        raw_status_value = body.get("status")
        canonical_status = normalize_mp_status(raw_status_value)
        raw_status_clean = str(raw_status_value).strip().lower()
        detail = _preserve_refund_detail(raw_status_clean, _extract_status_detail(body))
        return MercadoPagoOrderResult(
            id=str(order_id),
            status=canonical_status,
            status_detail=detail,
            external_reference=(
                str(body["external_reference"]) if body.get("external_reference") is not None else None
            ),
            monto=_parse_amount(body.get("total_amount")),
            raw_status=raw_status_clean,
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
        payment_type_id: str = "credit_card",
    ) -> MercadoPagoOrderResult:
        payload = self._build_order_payload(
            pedido_id=pedido_id,
            monto=monto,
            card_token=card_token,
            payment_method_id=payment_method_id,
            installments=installments,
            issuer_id=issuer_id,
            payer_email=payer_email,
            payment_type_id=payment_type_id,
        )
        try:
            return await asyncio.to_thread(self._crear_orden_sync, payload, idempotency_key)
        except MercadoPagoGatewayError:
            raise
        except _TIMEOUT_EXCEPTIONS as exc:
            raise MercadoPagoTimeoutError("Timed out while creating the MercadoPago order.") from exc
        except Exception as exc:
            raise MercadoPagoGatewayError("Could not create the MercadoPago order.") from exc

    async def obtener_orden(self, order_id: str) -> MercadoPagoOrderResult | None:
        try:
            return await asyncio.to_thread(self._obtener_orden_sync, order_id)
        except MercadoPagoGatewayError:
            raise
        except _TIMEOUT_EXCEPTIONS as exc:
            raise MercadoPagoTimeoutError("Timed out while retrieving the MercadoPago order.") from exc
        except Exception as exc:
            raise MercadoPagoGatewayError("Could not retrieve the MercadoPago order.") from exc

    def _build_preference_payload(
        self,
        *,
        pedido_id: int,
        items: list[dict[str, Any]],
        costo_envio: Decimal,
        payer_email: str,
        back_url: str,
    ) -> dict[str, Any]:
        mp_items: list[dict[str, Any]] = [
            {
                "title": str(item["nombre_snapshot"])[:256],
                "quantity": int(item["cantidad"]),
                "unit_price": float(Decimal(item["precio_snapshot"]).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)),
                "currency_id": "ARS",
            }
            for item in items
        ]
        shipping = Decimal(costo_envio).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        if shipping > 0:
            mp_items.append(
                {
                    "title": "Costo de envío",
                    "quantity": 1,
                    "unit_price": float(shipping),
                    "currency_id": "ARS",
                }
            )
        payload: dict[str, Any] = {
            "items": mp_items,
            "external_reference": str(pedido_id),
            "back_urls": {
                "success": back_url,
                "failure": back_url,
                "pending": back_url,
            },
        }
        if back_url.startswith("https://"):
            payload["auto_return"] = "approved"
        if payer_email:
            payload["payer"] = {"email": payer_email}
        if self._notification_url:
            payload["notification_url"] = _with_source_news_webhooks(self._notification_url)
        return payload

    def _parse_preference(self, raw: Any) -> MercadoPagoPreferenceResult:
        if not isinstance(raw, dict):
            raise MercadoPagoGatewayError("Unexpected MercadoPago preference response shape.")
        status_code = raw.get("status")
        body = raw.get("response")
        if status_code is not None:
            code_int = int(status_code)
            if code_int in _UNCERTAIN_HTTP_STATUSES:
                logger.warning("MercadoPago Preferences API timeout status=%s", code_int)
                raise MercadoPagoTimeoutError(f"MercadoPago timed out with status {code_int}.")
            if not (200 <= code_int < 300):
                logger.warning("MercadoPago Preferences API error status=%s body=%s", code_int, body)
                raise MercadoPagoGatewayError(f"MercadoPago responded with status {code_int}.")
        if not isinstance(body, dict):
            raise MercadoPagoGatewayError("MercadoPago preference body is not an object.")
        pref_id = body.get("id")
        init_point = body.get("init_point")
        if not pref_id or not init_point:
            raise MercadoPagoGatewayError("MercadoPago preference response is missing id or init_point.")
        sandbox_init = body.get("sandbox_init_point")
        return MercadoPagoPreferenceResult(
            id=str(pref_id),
            init_point=str(init_point),
            sandbox_init_point=str(sandbox_init) if sandbox_init else None,
        )

    def _crear_preferencia_sync(self, payload: dict[str, Any]) -> MercadoPagoPreferenceResult:
        raw = self._sdk.preference().create(payload)
        return self._parse_preference(raw)

    async def crear_preferencia(
        self,
        *,
        pedido_id: int,
        items: list[dict[str, Any]],
        costo_envio: Decimal,
        payer_email: str,
        back_url: str,
    ) -> MercadoPagoPreferenceResult:
        payload = self._build_preference_payload(
            pedido_id=pedido_id,
            items=items,
            costo_envio=costo_envio,
            payer_email=payer_email,
            back_url=back_url,
        )
        try:
            return await asyncio.to_thread(self._crear_preferencia_sync, payload)
        except MercadoPagoGatewayError:
            raise
        except _TIMEOUT_EXCEPTIONS as exc:
            raise MercadoPagoTimeoutError("Timed out while creating the MercadoPago preference.") from exc
        except Exception as exc:
            raise MercadoPagoGatewayError("Could not create the MercadoPago preference.") from exc

    def _parse_payment_body(self, body: dict[str, Any]) -> MercadoPagoOrderResult:
        payment_id = body.get("id")
        if payment_id is None:
            raise MercadoPagoGatewayError("MercadoPago payment response is missing id.")
        raw_status_value = body.get("status")
        canonical_status = normalize_mp_status(raw_status_value)
        raw_status_clean = str(raw_status_value).strip().lower()
        detail_raw = body.get("status_detail")
        detail = _preserve_refund_detail(
            raw_status_clean,
            str(detail_raw) if detail_raw else None,
        )
        return MercadoPagoOrderResult(
            id=str(payment_id),
            status=canonical_status,
            status_detail=detail,
            external_reference=(
                str(body["external_reference"]) if body.get("external_reference") is not None else None
            ),
            monto=_parse_amount(body.get("transaction_amount")),
            raw_status=raw_status_clean,
        )

    def _parse_payment(self, raw: Any, *, not_found_as_none: bool = False) -> MercadoPagoOrderResult | None:
        if not isinstance(raw, dict):
            raise MercadoPagoGatewayError("Unexpected MercadoPago payment response shape.")
        status_code = raw.get("status")
        body = raw.get("response")
        if not_found_as_none and status_code == 404:
            return None
        if status_code is not None:
            code_int = int(status_code)
            if code_int in _UNCERTAIN_HTTP_STATUSES:
                logger.warning("MercadoPago Payments API timeout status=%s", code_int)
                raise MercadoPagoTimeoutError(f"MercadoPago timed out with status {code_int}.")
            if not (200 <= code_int < 300):
                logger.warning("MercadoPago Payments API error status=%s body=%s", code_int, body)
                raise MercadoPagoGatewayError(f"MercadoPago responded with status {code_int}.")
        if not isinstance(body, dict):
            raise MercadoPagoGatewayError("MercadoPago payment body is not an object.")
        return self._parse_payment_body(body)

    def _obtener_pago_sync(self, payment_id: str) -> MercadoPagoOrderResult | None:
        raw = self._sdk.payment().get(payment_id)
        return self._parse_payment(raw, not_found_as_none=True)

    async def obtener_pago(self, payment_id: str) -> MercadoPagoOrderResult | None:
        try:
            return await asyncio.to_thread(self._obtener_pago_sync, payment_id)
        except MercadoPagoGatewayError:
            raise
        except _TIMEOUT_EXCEPTIONS as exc:
            raise MercadoPagoTimeoutError("Timed out while retrieving the MercadoPago payment.") from exc
        except Exception as exc:
            raise MercadoPagoGatewayError("Could not retrieve the MercadoPago payment.") from exc

    def _buscar_ultimo_pago_por_referencia_sync(
        self, external_reference: str
    ) -> MercadoPagoOrderResult | None:
        raw = self._sdk.payment().search(
            {
                "external_reference": external_reference,
                "sort": "date_created",
                "criteria": "desc",
            }
        )
        if not isinstance(raw, dict):
            raise MercadoPagoGatewayError("Unexpected MercadoPago payment search response shape.")
        status_code = raw.get("status")
        body = raw.get("response")
        if status_code is not None:
            code_int = int(status_code)
            if code_int in _UNCERTAIN_HTTP_STATUSES:
                logger.warning("MercadoPago Payments Search timeout status=%s", code_int)
                raise MercadoPagoTimeoutError(f"MercadoPago timed out with status {code_int}.")
            if not (200 <= code_int < 300):
                logger.warning("MercadoPago Payments Search error status=%s body=%s", code_int, body)
                raise MercadoPagoGatewayError(f"MercadoPago responded with status {code_int}.")
        if not isinstance(body, dict):
            raise MercadoPagoGatewayError("MercadoPago payment search body is not an object.")
        results = body.get("results")
        if not isinstance(results, list) or not results:
            return None
        parsed_results: list[MercadoPagoOrderResult] = []
        for item in results:
            if not isinstance(item, dict) or item.get("id") is None:
                continue
            try:
                parsed_results.append(self._parse_payment_body(item))
            except MercadoPagoGatewayError:
                continue
        if not parsed_results:
            return None
        for parsed in parsed_results:
            if parsed.status == "approved":
                return parsed
        return parsed_results[0]

    async def buscar_ultimo_pago_por_referencia(
        self, external_reference: str
    ) -> MercadoPagoOrderResult | None:
        try:
            return await asyncio.to_thread(
                self._buscar_ultimo_pago_por_referencia_sync, external_reference
            )
        except MercadoPagoGatewayError:
            raise
        except _TIMEOUT_EXCEPTIONS as exc:
            raise MercadoPagoTimeoutError("Timed out while searching MercadoPago payments.") from exc
        except Exception as exc:
            raise MercadoPagoGatewayError("Could not search MercadoPago payments.") from exc


def get_mercadopago_gateway() -> MercadoPagoGateway:
    settings = get_settings()
    access_token = settings.MP_ACCESS_TOKEN.strip()
    if not access_token:
        raise MercadoPagoNotConfiguredError()
    notification_url = settings.MP_NOTIFICATION_URL.strip() or None
    return MercadoPagoSdkGateway(access_token, notification_url=notification_url)
