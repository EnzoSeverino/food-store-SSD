from __future__ import annotations

from collections.abc import Callable

from mercadopago.webhook import InvalidWebhookSignatureError, WebhookSignatureValidator

from app.modules.pagos.gateway import MercadoPagoNotConfiguredError
from app.shared.errors import UnauthorizedError

DEFAULT_TOLERANCE_SECONDS = 300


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

    Raises ``MercadoPagoNotConfiguredError`` (503) when no webhook secret is
    configured, and ``UnauthorizedError`` (401) when the signature is missing,
    malformed, expired, or does not match.
    """
    if not secret or not secret.strip():
        raise MercadoPagoNotConfiguredError("MercadoPago webhook secret is not configured.")
    if not x_signature or not x_signature.strip():
        raise UnauthorizedError("Missing webhook signature.")

    kwargs: dict = {
        "x_signature": x_signature,
        "x_request_id": x_request_id,
        "data_id": data_id,
        "secret": secret,
        "tolerance_seconds": tolerance_seconds,
    }
    if now is not None:
        kwargs["now"] = now
    try:
        WebhookSignatureValidator.validate(**kwargs)
    except InvalidWebhookSignatureError:
        raise UnauthorizedError("Invalid webhook signature.") from None
