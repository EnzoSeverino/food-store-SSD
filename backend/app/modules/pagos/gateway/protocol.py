from __future__ import annotations

from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from typing import Any, Protocol
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from app.shared.errors import AppError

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
