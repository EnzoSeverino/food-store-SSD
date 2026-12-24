import base64
import json
from datetime import datetime, timedelta, timezone

import jwt
import pytest
from jwt import InvalidTokenError

from app.core.config import get_settings
from app.core.security import ALGORITHM, create_access_token, decode_token


def _set_env(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "postgresql://user:pass@localhost:5432/foodstore")
    monkeypatch.setenv("SECRET_KEY", "s" * 64)
    monkeypatch.setenv("CORS_ORIGINS", "http://localhost:5173")
    monkeypatch.setenv("JWT_ISSUER", "food-store-api")
    monkeypatch.setenv("JWT_AUDIENCE", "food-store-client")
    get_settings.cache_clear()


def _base_claims(**overrides):
    now = datetime.now(timezone.utc)
    claims = {
        "sub": "1",
        "email": "a@b.com",
        "roles": [],
        "iat": now,
        "exp": now + timedelta(minutes=30),
        "jti": "test-jti-1",
        "iss": "food-store-api",
        "aud": "food-store-client",
    }
    claims.update(overrides)
    return claims


def test_create_and_decode_token(monkeypatch):
    _set_env(monkeypatch)
    token = create_access_token(subject="123", email="a@b.com", roles=["ADMIN"])
    payload = decode_token(token)
    assert payload["sub"] == "123"
    assert payload["email"] == "a@b.com"
    assert payload["roles"] == ["ADMIN"]
    assert payload["iss"] == "food-store-api"
    assert payload["aud"] == "food-store-client"
    assert "iat" in payload
    assert "exp" in payload
    assert "jti" in payload and payload["jti"]


def test_jti_is_unique_per_token(monkeypatch):
    _set_env(monkeypatch)
    first = decode_token(create_access_token(subject="123", email="a@b.com", roles=["CLIENT"]))
    second = decode_token(create_access_token(subject="123", email="a@b.com", roles=["CLIENT"]))
    assert first["jti"] != second["jti"]


def test_invalid_signature_fails(monkeypatch):
    _set_env(monkeypatch)
    token = create_access_token(subject="1", email="a@b.com", roles=[])
    with pytest.raises(InvalidTokenError):
        jwt.decode(
            token,
            "t" * 64,
            algorithms=[ALGORITHM],
            issuer="food-store-api",
            audience="food-store-client",
        )


def test_expired_token_fails(monkeypatch):
    _set_env(monkeypatch)
    token = create_access_token(subject="1", email="a@b.com", roles=[], expires_minutes=-1)
    with pytest.raises(InvalidTokenError):
        decode_token(token)


def test_wrong_issuer_rejected(monkeypatch):
    _set_env(monkeypatch)
    token = jwt.encode(_base_claims(iss="other-issuer"), "s" * 64, algorithm=ALGORITHM)
    with pytest.raises(InvalidTokenError):
        decode_token(token)


def test_wrong_audience_rejected(monkeypatch):
    _set_env(monkeypatch)
    token = jwt.encode(_base_claims(aud="other-audience"), "s" * 64, algorithm=ALGORITHM)
    with pytest.raises(InvalidTokenError):
        decode_token(token)


@pytest.mark.parametrize("missing_claim", ["sub", "exp", "iat", "jti", "iss", "aud"])
def test_missing_required_claim_rejected(monkeypatch, missing_claim):
    _set_env(monkeypatch)
    claims = _base_claims()
    claims.pop(missing_claim)
    token = jwt.encode(claims, "s" * 64, algorithm=ALGORITHM)
    with pytest.raises(InvalidTokenError):
        decode_token(token)


def test_alg_none_rejected(monkeypatch):
    _set_env(monkeypatch)

    def b64u(data: bytes) -> str:
        return base64.urlsafe_b64encode(data).rstrip(b"=").decode()

    bad = ".".join([
        b64u(json.dumps({"alg": "none", "typ": "JWT"}).encode()),
        b64u(json.dumps({"sub": "1", "email": "a@b.com", "roles": []}).encode()),
        "",
    ])
    with pytest.raises(InvalidTokenError):
        decode_token(bad)


def test_alg_rs256_rejected(monkeypatch):
    _set_env(monkeypatch)

    def b64u(data: bytes) -> str:
        return base64.urlsafe_b64encode(data).rstrip(b"=").decode()

    bad = ".".join([
        b64u(json.dumps({"alg": "RS256", "typ": "JWT"}).encode()),
        b64u(json.dumps({"sub": "1"}).encode()),
        "sig",
    ])
    with pytest.raises(InvalidTokenError):
        decode_token(bad)
