from __future__ import annotations

import logging
import time
from collections.abc import Callable

from mercadopago.webhook import InvalidWebhookSignatureError, WebhookSignatureValidator

from app.modules.pagos.gateway import MercadoPagoNotConfiguredError
from app.shared.errors import UnauthorizedError

logger = logging.getLogger(__name__)

DEFAULT_TOLERANCE_SECONDS = 300
_MS_TIMESTAMP_THRESHOLD = 100_000_000_000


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
