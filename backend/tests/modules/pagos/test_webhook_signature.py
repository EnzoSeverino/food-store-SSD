from __future__ import annotations

import hashlib
import hmac
import time

import pytest

from app.modules.pagos.gateway import MercadoPagoNotConfiguredError
from app.modules.pagos.webhook import validate_webhook_signature
from app.shared.errors import UnauthorizedError

SECRET = "test-webhook-secret"


def _signature(*, data_id: str | None, request_id: str | None, ts: int, secret: str = SECRET) -> str:
    parts = []
    if data_id:
        parts.append(f"id:{data_id}")
    if request_id:
        parts.append(f"request-id:{request_id}")
    parts.append(f"ts:{ts}")
    manifest = ";".join(parts) + ";"
    digest = hmac.new(secret.encode("utf-8"), manifest.encode("utf-8"), hashlib.sha256).hexdigest()
    return f"ts={ts},v1={digest}"


def _now_ms() -> int:
    return int(time.time() * 1000)


def test_valid_signature_is_accepted():
    ts = int(time.time())
    sig = _signature(data_id="ORD-1", request_id="req-1", ts=ts)

    validate_webhook_signature(
        x_signature=sig,
        x_request_id="req-1",
        data_id="ORD-1",
        secret=SECRET,
        tolerance_seconds=300,
        now=_now_ms,
    )


def test_valid_signature_without_request_id_is_accepted():
    ts = int(time.time())
    sig = _signature(data_id="ORD-1", request_id=None, ts=ts)

    validate_webhook_signature(
        x_signature=sig,
        x_request_id=None,
        data_id="ORD-1",
        secret=SECRET,
    )


def test_mismatched_signature_is_rejected():
    ts = int(time.time())
    sig = _signature(data_id="ORD-1", request_id="req-1", ts=ts, secret="other-secret")

    with pytest.raises(UnauthorizedError):
        validate_webhook_signature(
            x_signature=sig,
            x_request_id="req-1",
            data_id="ORD-1",
            secret=SECRET,
        )


def test_signature_for_different_data_id_is_rejected():
    ts = int(time.time())
    sig = _signature(data_id="ORD-1", request_id="req-1", ts=ts)

    with pytest.raises(UnauthorizedError):
        validate_webhook_signature(
            x_signature=sig,
            x_request_id="req-1",
            data_id="ORD-2",
            secret=SECRET,
            now=_now_ms,
        )


def test_missing_signature_header_is_rejected():
    with pytest.raises(UnauthorizedError):
        validate_webhook_signature(
            x_signature=None,
            x_request_id="req-1",
            data_id="ORD-1",
            secret=SECRET,
        )

    with pytest.raises(UnauthorizedError):
        validate_webhook_signature(
            x_signature="   ",
            x_request_id="req-1",
            data_id="ORD-1",
            secret=SECRET,
        )


@pytest.mark.parametrize("header", ["", "garbage", "ts=abc,v1=deadbeef", "ts=123", "v1=deadbeef"])
def test_malformed_signature_header_is_rejected(header):
    with pytest.raises(UnauthorizedError):
        validate_webhook_signature(
            x_signature=header or " ",
            x_request_id="req-1",
            data_id="ORD-1",
            secret=SECRET,
            now=_now_ms,
        )


def test_expired_timestamp_is_rejected():
    ts = int(time.time()) - 3600
    sig = _signature(data_id="ORD-1", request_id="req-1", ts=ts)

    with pytest.raises(UnauthorizedError):
        validate_webhook_signature(
            x_signature=sig,
            x_request_id="req-1",
            data_id="ORD-1",
            secret=SECRET,
            tolerance_seconds=300,
            now=_now_ms,
        )


def test_empty_secret_is_misconfiguration():
    ts = int(time.time())
    sig = _signature(data_id="ORD-1", request_id="req-1", ts=ts)

    with pytest.raises(MercadoPagoNotConfiguredError):
        validate_webhook_signature(
            x_signature=sig,
            x_request_id="req-1",
            data_id="ORD-1",
            secret="",
        )

    with pytest.raises(MercadoPagoNotConfiguredError):
        validate_webhook_signature(
            x_signature=sig,
            x_request_id="req-1",
            data_id="ORD-1",
            secret=None,
        )
