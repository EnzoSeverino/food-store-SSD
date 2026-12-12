import re

from app.core.config import get_settings
from app.core.security import access_token_expires_in, create_refresh_token, hash_refresh_token


def test_refresh_token_is_an_opaque_uuid4_string():
    token = create_refresh_token()

    assert len(token) == 36
    assert token.count("-") == 4
    # No claims are readable: the value is only an identifier.
    assert "." not in token


def test_refresh_tokens_are_unique():
    tokens = {create_refresh_token() for _ in range(500)}

    assert len(tokens) == 500


def test_hash_is_a_64_character_hex_digest():
    token = create_refresh_token()
    digest = hash_refresh_token(token)

    assert len(digest) == 64
    assert re.fullmatch(r"[0-9a-f]{64}", digest)


def test_hash_differs_from_the_token_and_is_deterministic():
    token = create_refresh_token()

    assert hash_refresh_token(token) != token
    assert hash_refresh_token(token) == hash_refresh_token(token)


def test_access_token_expires_in_matches_the_configured_window(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "postgresql://user:pass@localhost:5432/foodstore")
    monkeypatch.setenv("SECRET_KEY", "s" * 64)
    monkeypatch.setenv("ACCESS_TOKEN_EXPIRE_MINUTES", "30")
    get_settings.cache_clear()

    assert access_token_expires_in() == 1800
