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
