import pytest
from datetime import timedelta

from jose import JWTError, jwt

from app.core.config import Settings, get_settings
from app.core.security import create_access_token, decode_token


def _set_env(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "postgresql://user:pass@localhost:5432/foodstore")
    monkeypatch.setenv("SECRET_KEY", "s" * 64)
    monkeypatch.setenv("CORS_ORIGINS", "http://localhost:5173")
    get_settings.cache_clear()


def test_create_and_decode_token(monkeypatch):
    _set_env(monkeypatch)
    token = create_access_token(subject="123", email="a@b.com", roles=["ADMIN"])
    payload = decode_token(token)
    assert payload["sub"] == "123"
    assert payload["email"] == "a@b.com"
    assert payload["roles"] == ["ADMIN"]
    assert "exp" in payload


def test_invalid_signature_fails(monkeypatch):
    _set_env(monkeypatch)
    token = create_access_token(subject="1", email="a@b.com", roles=[])
    # decode with wrong key
    with pytest.raises(JWTError):
        jwt.decode(token, "t" * 64, algorithms=["HS256"])


def test_expired_token_fails(monkeypatch):
    _set_env(monkeypatch)
    token = create_access_token(subject="1", email="a@b.com", roles=[], expires_minutes=-1)
    with pytest.raises(JWTError):
        decode_token(token)


def test_alg_none_rejected(monkeypatch):
    _set_env(monkeypatch)
    # Craft a token with alg none
    token = jwt.encode({"sub": "1", "email": "a@b.com", "roles": []}, "s" * 64, algorithm="HS256")
    header, payload, sig = token.split(".")
    # naive 'none' token (unsigned)
    import base64, json
    def b64u(data: bytes) -> str:
        return base64.urlsafe_b64encode(data).rstrip(b"=").decode()
    bad = ".".join([
        b64u(json.dumps({"alg":"none","typ":"JWT"}).encode()),
        b64u(json.dumps({"sub":"1","email":"a@b.com","roles":[]}).encode()),
        "",
    ])
    with pytest.raises(Exception):
        decode_token(bad)


def test_alg_rs256_rejected(monkeypatch):
    _set_env(monkeypatch)
    # A token claiming RS256 should not be accepted by our HS256-only decoder.
    import base64, json
    def b64u(data: bytes) -> str:
        return base64.urlsafe_b64encode(data).rstrip(b"=").decode()
    bad = ".".join([
        b64u(json.dumps({"alg":"RS256","typ":"JWT"}).encode()),
        b64u(json.dumps({"sub":"1"}).encode()),
        "sig",
    ])
    with pytest.raises(Exception):
        decode_token(bad)
