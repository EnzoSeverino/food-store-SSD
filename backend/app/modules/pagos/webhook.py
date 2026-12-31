from __future__ import annotations

import logging
import time
from collections.abc import Callable

from fastapi import Request
from mercadopago.webhook import InvalidWebhookSignatureError, WebhookSignatureValidator

from app.modules.pagos.gateway import MercadoPagoNotConfiguredError
from app.shared.errors import UnauthorizedError

logger = logging.getLogger(__name__)

DEFAULT_TOLERANCE_SECONDS = 300
SUPPORTED_NOTIFICATION_TYPES = frozenset({"order", "payment"})
_MS_TIMESTAMP_THRESHOLD = 100_000_000_000


async def read_json_body(request: Request) -> dict | None:
    try:
        body = await request.json()
    except Exception:
        return None
    return body if isinstance(body, dict) else None


def extract_resource_id(request: Request, body: dict | None) -> str | None:
    raw = request.query_params.get("data.id")
    if raw is None:
        raw = request.query_params.get("data_id")
    if raw is None and body is not None:
        data = body.get("data")
        if isinstance(data, dict) and data.get("id") is not None:
            raw = str(data["id"])
    if raw is None:
        return None
    cleaned = str(raw).strip()
    return cleaned or None


def extract_notification_type(request: Request, body: dict | None) -> str | None:
    raw = None
    if body is not None:
        raw = body.get("type") or body.get("topic")
    if not raw:
        raw = request.query_params.get("type") or request.query_params.get("topic")
    if raw is None:
        return None
    cleaned = str(raw).strip().lower()
    return cleaned or None


def is_supported_notification(resource_id: str | None, notification_type: str | None) -> bool:
    return bool(
        resource_id and (notification_type is None or notification_type in SUPPORTED_NOTIFICATION_TYPES)
    )


def _extract_ts(x_signature: str) -> int | None:
    for part in x_signature.split(","):
        if "=" not in part:
            continue
        key, value = part.split("=", 1)
        if key.strip().lower() == "ts":
            cleaned = value.strip()
            if cleaned.isdigit():
                return int(cleaned)
            return None
    return None


def validate_webhook_signature(
    *,
    x_signature: str | None,
    x_request_id: str | None,
    data_id: str | None,
    secret: str | None,
    tolerance_seconds: int | None = DEFAULT_TOLERANCE_SECONDS,
    now: Callable[[], int] | None = None,
) -> None:
    """Validate a MercadoPago webhook signature.

    Normalizes alphanumeric ``data.id`` values to lowercase per MercadoPago's
    webhook signing specification, accepts ``ts`` in either seconds or
    milliseconds, logs the failure reason without leaking the secret, and
    raises ``MercadoPagoNotConfiguredError`` (503) when no webhook secret is
    configured or ``UnauthorizedError`` (401) when the signature is invalid.
    """
    if not secret or not secret.strip():
        raise MercadoPagoNotConfiguredError("MercadoPago webhook secret is not configured.")
    if not x_signature or not x_signature.strip():
        logger.warning(
            "Rejected MercadoPago webhook signature: reason=MissingSignatureHeader request_id=%s data_id=%s",
            x_request_id,
            data_id,
        )
        raise UnauthorizedError("Missing webhook signature.")

    normalized_data_id = data_id.strip().lower() if data_id and data_id.strip() else None

    try:
        WebhookSignatureValidator.validate(
            x_signature=x_signature,
            x_request_id=x_request_id,
            data_id=normalized_data_id,
            secret=secret,
            tolerance_seconds=None,
        )
    except InvalidWebhookSignatureError as exc:
        logger.warning(
            "Rejected MercadoPago webhook signature: reason=%s request_id=%s data_id=%s",
            exc.reason.value,
            exc.request_id,
            data_id,
        )
        raise UnauthorizedError("Invalid webhook signature.") from None

    if tolerance_seconds is not None:
        ts_value = _extract_ts(x_signature)
        if ts_value is None:
            logger.warning(
                "Rejected MercadoPago webhook signature: reason=MissingTimestamp request_id=%s data_id=%s",
                x_request_id,
                data_id,
            )
            raise UnauthorizedError("Invalid webhook signature.")
        now_ms = now() if now is not None else int(time.time() * 1000)
        ts_ms = ts_value if ts_value >= _MS_TIMESTAMP_THRESHOLD else ts_value * 1000
        if abs(now_ms - ts_ms) > tolerance_seconds * 1000:
            logger.warning(
                "Rejected MercadoPago webhook signature: reason=TimestampOutOfTolerance request_id=%s data_id=%s",
                x_request_id,
                data_id,
            )
            raise UnauthorizedError("Invalid webhook signature.")
