import pytest
from pydantic import ValidationError

from app.core.config import Settings


def _base(**overrides):
    data = {
        "DATABASE_URL": "postgresql://user:password@localhost:5432/foodstore",
        "SECRET_KEY": "x" * 64,
    }
    data.update(overrides)
    return data


def test_database_url_is_normalized_to_psycopg_driver():
    settings = Settings(**_base())
    assert settings.DATABASE_URL == "postgresql+psycopg://user:password@localhost:5432/foodstore"


def test_database_url_postgres_scheme_is_normalized():
    settings = Settings(**_base(DATABASE_URL="postgres://u:p@localhost:5432/db"))
    assert settings.DATABASE_URL == "postgresql+psycopg://u:p@localhost:5432/db"


def test_cors_origins_accepts_comma_separated_string():
    settings = Settings(**_base(CORS_ORIGINS="http://localhost:5173"))
    assert settings.CORS_ORIGINS == ["http://localhost:5173"]


def test_cors_origins_accepts_json_array_string():
    settings = Settings(**_base(CORS_ORIGINS='["http://localhost:5173","http://localhost:3000"]'))
    assert settings.CORS_ORIGINS == ["http://localhost:5173", "http://localhost:3000"]


def test_short_secret_key_fails():
    with pytest.raises(ValidationError):
        Settings(**_base(SECRET_KEY="short"))


def test_mercadopago_settings_default_empty():
    settings = Settings(_env_file=None, **_base())

    assert settings.MP_ACCESS_TOKEN == ""
    assert settings.MP_PUBLIC_KEY == ""
    assert settings.MP_WEBHOOK_SECRET == ""
    assert settings.MP_NOTIFICATION_URL == ""


def test_mercadopago_settings_accept_values():
    settings = Settings(
        **_base(
            MP_ACCESS_TOKEN="TEST-access",
            MP_PUBLIC_KEY="TEST-public",
            MP_WEBHOOK_SECRET="secret-123",
            MP_NOTIFICATION_URL="https://example.com/api/v1/pagos/webhook",
        )
    )

    assert settings.MP_ACCESS_TOKEN == "TEST-access"
    assert settings.MP_PUBLIC_KEY == "TEST-public"
    assert settings.MP_WEBHOOK_SECRET == "secret-123"
    assert settings.MP_NOTIFICATION_URL == "https://example.com/api/v1/pagos/webhook"


def test_bcrypt_rounds_default_is_12_for_production(monkeypatch):
    monkeypatch.delenv("BCRYPT_ROUNDS", raising=False)
    settings = Settings(_env_file=None, **_base())

    assert settings.BCRYPT_ROUNDS == 12


def test_bcrypt_rounds_can_be_configured_via_environment(monkeypatch):
    monkeypatch.setenv("BCRYPT_ROUNDS", "4")
    settings = Settings(_env_file=None, **_base())

    assert settings.BCRYPT_ROUNDS == 4


def test_bcrypt_rounds_rejects_out_of_range_values():
    with pytest.raises(ValidationError):
        Settings(_env_file=None, **_base(BCRYPT_ROUNDS=3))
    with pytest.raises(ValidationError):
        Settings(_env_file=None, **_base(BCRYPT_ROUNDS=32))


def test_environment_docs_and_rate_limit_defaults(monkeypatch):
    for var in ("ENVIRONMENT", "ENABLE_DOCS", "RATE_LIMIT_STORAGE_URI", "RATE_LIMIT_DEFAULT", "TRUSTED_PROXIES"):
        monkeypatch.delenv(var, raising=False)
    settings = Settings(_env_file=None, **_base())

    assert settings.ENVIRONMENT == "development"
    assert settings.docs_enabled is True
    assert settings.RATE_LIMIT_STORAGE_URI == "memory://"
    assert settings.RATE_LIMIT_DEFAULT == "200/minute"
    assert settings.TRUSTED_PROXIES == []

    prod = Settings(_env_file=None, **_base(ENVIRONMENT="production"))
    assert prod.docs_enabled is False

    prod_docs = Settings(_env_file=None, **_base(ENVIRONMENT="production", ENABLE_DOCS=True))
    assert prod_docs.docs_enabled is True

    proxies = Settings(_env_file=None, **_base(TRUSTED_PROXIES="10.0.0.0/8, 172.16.0.1"))
    assert proxies.TRUSTED_PROXIES == ["10.0.0.0/8", "172.16.0.1"]


def test_cookie_policy_defaults_and_validation(monkeypatch):
    for var in ("ENVIRONMENT", "COOKIE_SECURE", "COOKIE_SAMESITE"):
        monkeypatch.delenv(var, raising=False)
    dev = Settings(_env_file=None, **_base())
    assert dev.cookie_secure is False
    assert dev.COOKIE_SAMESITE == "lax"

    prod = Settings(_env_file=None, **_base(ENVIRONMENT="production"))
    assert prod.cookie_secure is True

    staging = Settings(_env_file=None, **_base(ENVIRONMENT="staging"))
    assert staging.cookie_secure is True

    override = Settings(_env_file=None, **_base(ENVIRONMENT="production", COOKIE_SECURE=False))
    assert override.cookie_secure is False

    cross_site = Settings(
        _env_file=None,
        **_base(ENVIRONMENT="production", COOKIE_SAMESITE="None"),
    )
    assert cross_site.COOKIE_SAMESITE == "none"
    assert cross_site.cookie_secure is True

    with pytest.raises(ValidationError):
        Settings(_env_file=None, **_base(COOKIE_SAMESITE="none", COOKIE_SECURE=False))

    with pytest.raises(ValidationError):
        Settings(_env_file=None, **_base(CORS_ORIGINS="*"))

    with pytest.raises(ValidationError):
        Settings(_env_file=None, **_base(CORS_ORIGINS=["http://localhost:5173", "*"]))
