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


def _fake_request(peer: str, xff: str | None = None):
    headers = {"x-forwarded-for": xff} if xff is not None else {}
    return SimpleNamespace(
        client=SimpleNamespace(host=peer),
        headers=headers,
        url=SimpleNamespace(path="/api/v1/auth/login"),
    )


def test_get_client_ip_ignores_xff_when_no_trusted_proxies(monkeypatch):
    from app.core.config import get_settings
    from app.core.rate_limit import get_client_ip

    monkeypatch.setenv("DATABASE_URL", "postgresql://u:p@localhost:5432/db")
    monkeypatch.setenv("SECRET_KEY", "x" * 64)
    monkeypatch.setenv("TRUSTED_PROXIES", "")
    get_settings.cache_clear()

    assert get_client_ip(_fake_request("10.0.0.2", "1.2.3.4")) == "10.0.0.2"


def test_get_client_ip_ignores_xff_from_untrusted_peer(monkeypatch):
    from app.core.config import get_settings
    from app.core.rate_limit import get_client_ip

    monkeypatch.setenv("DATABASE_URL", "postgresql://u:p@localhost:5432/db")
    monkeypatch.setenv("SECRET_KEY", "x" * 64)
    monkeypatch.setenv("TRUSTED_PROXIES", "10.0.0.0/8")
    get_settings.cache_clear()

    assert get_client_ip(_fake_request("203.0.113.5", "1.2.3.4")) == "203.0.113.5"


def test_get_client_ip_walks_xff_right_to_left_from_trusted_proxy(monkeypatch):
    from app.core.config import get_settings
    from app.core.rate_limit import get_client_ip

    monkeypatch.setenv("DATABASE_URL", "postgresql://u:p@localhost:5432/db")
    monkeypatch.setenv("SECRET_KEY", "x" * 64)
    monkeypatch.setenv("TRUSTED_PROXIES", "10.0.0.0/8")
    get_settings.cache_clear()

    # Client spoofed 9.9.9.9, real client is 198.51.100.7, inner proxy is 10.0.0.5
    req = _fake_request("10.0.0.2", "9.9.9.9, 198.51.100.7, 10.0.0.5")
    assert get_client_ip(req) == "198.51.100.7"
