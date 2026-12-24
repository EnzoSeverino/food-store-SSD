from __future__ import annotations

import pytest
from sqlalchemy import text

from app.core.config import Settings, get_settings
from app.db.seed import _require_admin_env, seed


@pytest.fixture
def clear_admin_env(monkeypatch):
    for var in ("ADMIN_EMAIL", "ADMIN_PASSWORD", "ADMIN_NOMBRE"):
        monkeypatch.delenv(var, raising=False)
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


def test_require_admin_env_reads_from_dotenv_without_os_environ(tmp_path, monkeypatch, clear_admin_env):
    env_file = tmp_path / ".env"
    env_file.write_text(
        "\n".join([
            "DATABASE_URL=postgresql://user:pass@localhost:5432/foodstore",
            f"SECRET_KEY={'x' * 64}",
            "ADMIN_EMAIL=  Admin@FoodStore.local  ",
            'ADMIN_PASSWORD="  KeepSpaces123!  "',
            "ADMIN_NOMBRE=  Admin Seed  ",
        ]),
        encoding="utf-8",
    )
    monkeypatch.chdir(tmp_path)
    get_settings.cache_clear()

    email, password, nombre = _require_admin_env()

    assert email == "admin@foodstore.local"
    assert password == "  KeepSpaces123!  "
    assert nombre == "Admin Seed"


@pytest.mark.parametrize(
    "missing_var, overrides",
    [
        ("ADMIN_EMAIL", {"ADMIN_EMAIL": "", "ADMIN_PASSWORD": "pw", "ADMIN_NOMBRE": "Admin"}),
        ("ADMIN_PASSWORD", {"ADMIN_EMAIL": "a@b.com", "ADMIN_PASSWORD": "", "ADMIN_NOMBRE": "Admin"}),
        ("ADMIN_NOMBRE", {"ADMIN_EMAIL": "a@b.com", "ADMIN_PASSWORD": "pw", "ADMIN_NOMBRE": "   "}),
    ],
)
def test_require_admin_env_fails_explicitly_when_missing(missing_var, overrides, clear_admin_env):
    settings = Settings(
        _env_file=None,
        DATABASE_URL="postgresql://user:pass@localhost:5432/foodstore",
        SECRET_KEY="x" * 64,
        **overrides,
    )
    with pytest.raises(SystemExit) as excinfo:
        _require_admin_env(settings)
    assert f"Missing required environment variable: {missing_var}" == str(excinfo.value)


@pytest.mark.asyncio
async def test_seed_reads_admin_vars_from_dotenv_and_is_idempotent(
    tmp_path, monkeypatch, settings, db_engine, clean_tables, clear_admin_env
):
    env_file = tmp_path / ".env"
    env_file.write_text(
        "\n".join([
            f"DATABASE_URL={settings.TEST_DATABASE_URL}",
            f"SECRET_KEY={settings.SECRET_KEY}",
            "ADMIN_EMAIL=dotenv-admin@example.com",
            "ADMIN_PASSWORD=DotEnvSecret123!",
            "ADMIN_NOMBRE=DotEnv Admin",
        ]),
        encoding="utf-8",
    )
    monkeypatch.chdir(tmp_path)
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.delenv("SECRET_KEY", raising=False)
    get_settings.cache_clear()

    await seed()
    await seed()

    async with db_engine.connect() as conn:
        count = (
            await conn.execute(
                text(
                    """
                    SELECT COUNT(*)
                    FROM usuarios u
                    JOIN usuarios_roles ur ON ur.usuario_id = u.id
                    WHERE u.email = 'dotenv-admin@example.com' AND ur.rol_codigo = 'ADMIN'
                    """
                )
            )
        ).scalar_one()
    assert count == 1
