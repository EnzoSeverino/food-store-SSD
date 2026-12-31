from __future__ import annotations

from mercadopago import SDK

from app.core.config import get_settings
from app.modules.pagos.gateway.mercadopago_sdk import MercadoPagoSdkGateway
from app.modules.pagos.gateway.protocol import (
    _REFUND_RAW_STATUSES,
    _STATUS_MAP,
    _TIMEOUT_EXCEPTIONS,
    _UNCERTAIN_HTTP_STATUSES,
    MercadoPagoGateway,
    MercadoPagoGatewayError,
    MercadoPagoNotConfiguredError,
    MercadoPagoOrderResult,
    MercadoPagoPreferenceResult,
    MercadoPagoTimeoutError,
    _extract_status_detail,
    _format_amount,
    _parse_amount,
    _preserve_refund_detail,
    _with_source_news_webhooks,
    normalize_mp_status,
)


def get_mercadopago_gateway() -> MercadoPagoGateway:
    settings = get_settings()
    access_token = settings.MP_ACCESS_TOKEN.strip()
    if not access_token:
        raise MercadoPagoNotConfiguredError()
    notification_url = settings.MP_NOTIFICATION_URL.strip() or None
    return MercadoPagoSdkGateway(access_token, notification_url=notification_url)


__all__ = [
    "SDK",
    "get_settings",
    "get_mercadopago_gateway",
    "MercadoPagoGateway",
    "MercadoPagoGatewayError",
    "MercadoPagoNotConfiguredError",
    "MercadoPagoOrderResult",
    "MercadoPagoPreferenceResult",
    "MercadoPagoSdkGateway",
    "MercadoPagoTimeoutError",
    "normalize_mp_status",
    "_REFUND_RAW_STATUSES",
    "_STATUS_MAP",
    "_TIMEOUT_EXCEPTIONS",
    "_UNCERTAIN_HTTP_STATUSES",
    "_extract_status_detail",
    "_format_amount",
    "_parse_amount",
    "_preserve_refund_detail",
    "_with_source_news_webhooks",
]
