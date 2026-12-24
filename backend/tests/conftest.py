import asyncio
import os
import subprocess
import sys
from pathlib import Path

import pytest
import pytest_asyncio
from sqlalchemy import text

# psycopg async requires a selector-based event loop on Windows.
if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

# Integration tests use a cheap bcrypt cost; production defaults to 12.
os.environ["BCRYPT_ROUNDS"] = "4"

from app.core import database as database_module
from app.core.config import Settings, get_settings
from app.core.database import create_engine, create_session_factory
from app.core.rate_limit import limiter


BACKEND_DIR = Path(__file__).resolve().parents[1]

# Children before parents so DELETE never trips a foreign key.
DELETE_ORDER = (
    "webhook_events",
    "historial_estados_pedido",
    "detalles_pedido",
    "pagos",
    "configuracion",
    "pedidos",
    "usuarios_roles",
    "refresh_tokens",
    "direcciones",
    "producto_ingredientes",
    "producto_categorias",
    "productos",
    "ingredientes",
    "categorias",
    "usuarios",
    "roles",
    "estados_pedido",
    "formas_pago",
)


@pytest.fixture(scope="session")
def settings() -> Settings:
    get_settings.cache_clear()
    s = Settings()
    return s


@pytest.fixture(scope="session", autouse=True)
def apply_migrations(settings: Settings) -> None:
    env = os.environ.copy()
    env["DATABASE_URL"] = settings.TEST_DATABASE_URL
    env["SECRET_KEY"] = settings.SECRET_KEY
    subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=BACKEND_DIR,
        env=env,
        check=True,
        capture_output=True,
        text=True,
    )
    yield


async def _delete_all(engine) -> None:
    async with engine.begin() as conn:
        for table in DELETE_ORDER:
            await conn.execute(text(f'DELETE FROM "{table}"'))
        sequences = (
            await conn.execute(
                text("SELECT sequencename FROM pg_sequences WHERE schemaname = 'public'")
            )
        ).scalars().all()
        for sequence in sequences:
            await conn.execute(text(f'ALTER SEQUENCE "{sequence}" RESTART WITH 1'))


@pytest_asyncio.fixture(scope="session")
async def db_engine(settings, apply_migrations):
    engine = create_engine(settings.TEST_DATABASE_URL)
    database_module._engine = engine
    database_module._async_session_factory = create_session_factory(engine)
    yield engine
    await _delete_all(engine)
    await engine.dispose()
    database_module._engine = None
    database_module._async_session_factory = None


@pytest.fixture(autouse=True)
def reset_rate_limiter() -> None:
    limiter.reset()
    yield
    limiter.reset()


@pytest_asyncio.fixture
async def clean_tables(db_engine):
    await _delete_all(db_engine)
    yield


@pytest_asyncio.fixture
async def db_session_factory(db_engine, clean_tables):
    return create_session_factory(db_engine)


@pytest_asyncio.fixture
async def db_session(db_session_factory):
    async with db_session_factory() as session:
        try:
            yield session
        finally:
            await session.rollback()
