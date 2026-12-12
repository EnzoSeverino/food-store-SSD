import json
from types import SimpleNamespace

import pytest
from slowapi.errors import RateLimitExceeded

from app.shared.handlers import rate_limit_error_handler


class _Request:
    url = SimpleNamespace(path="/api/v1/auth/login")


def _exc_with_expiry(seconds: int) -> RateLimitExceeded:
    # The handler only needs .limit.limit.get_expiry() and .detail.
    exc = RateLimitExceeded.__new__(RateLimitExceeded)
    exc.limit = SimpleNamespace(limit=SimpleNamespace(get_expiry=lambda: seconds))
    exc.detail = "5 per 15 minutes"
    return exc


@pytest.mark.asyncio
async def test_retry_after_matches_the_login_window():
    response = await rate_limit_error_handler(_Request(), _exc_with_expiry(900))

    assert response.status_code == 429
    assert response.headers["Retry-After"] == "900"
    assert int(response.headers["Retry-After"]) > 0


@pytest.mark.asyncio
async def test_retry_after_matches_the_register_window():
    response = await rate_limit_error_handler(_Request(), _exc_with_expiry(3600))

    assert response.status_code == 429
    assert response.headers["Retry-After"] == "3600"


@pytest.mark.asyncio
async def test_retry_after_keeps_the_problem_envelope():
    body = json.loads((await rate_limit_error_handler(_Request(), _exc_with_expiry(900))).body)

    assert body["status"] == 429
    assert body["type"] == "urn:foodstore:error:rate-limit"
    assert body["instance"] == "/api/v1/auth/login"
    assert body["detail"]


@pytest.mark.asyncio
async def test_retry_after_falls_back_to_a_positive_integer():
    exc = RateLimitExceeded.__new__(RateLimitExceeded)
    exc.limit = None
    exc.detail = "unavailable"

    response = await rate_limit_error_handler(_Request(), exc)

    assert response.status_code == 429
    assert int(response.headers["Retry-After"]) > 0
