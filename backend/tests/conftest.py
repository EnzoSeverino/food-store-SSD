import asyncio
import os
import subprocess
import sys
from pathlib import Path

import pytest
import pytest_asyncio

# psycopg async requires a selector-based event loop on Windows.
if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

from app.core.config import Settings, get_settings
from app.core.database import create_engine, create_session_factory, reset_database_state


BACKEND_DIR = Path(__file__).resolve().parents[1]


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


@pytest_asyncio.fixture
async def db_engine(settings):
    reset_database_state()
    engine = create_engine(settings.TEST_DATABASE_URL, use_null_pool=True)
    yield engine
    await engine.dispose()


@pytest_asyncio.fixture
async def db_session_factory(db_engine):
    return create_session_factory(db_engine)


@pytest_asyncio.fixture
async def db_session(db_session_factory):
    async with db_session_factory() as session:
        try:
            yield session
        finally:
            await session.rollback()


async def _truncate_all(db_engine) -> None:
    async with db_engine.begin() as conn:
        table_names = await conn.run_sync(
            lambda sync_conn: [
                row[0]
                for row in sync_conn.exec_driver_sql(
                    """
                    SELECT tablename FROM pg_tables
                    WHERE schemaname = 'public'
                      AND tablename IN (
                        'usuarios','roles','usuarios_roles',
                        'refresh_tokens','estados_pedido','formas_pago','categorias','ingredientes',
                        'productos','producto_categorias','producto_ingredientes','direcciones',
                        'historial_estados_pedido','detalles_pedido','pagos','pedidos'
                      )
                    """
                ).fetchall()
            ]
        )
        if table_names:
            joined = ", ".join(
                f'"{t}"'
                for t in [
                    "historial_estados_pedido",
                    "detalles_pedido",
                    "pagos",
                    "pedidos",
                    "usuarios_roles",
                    "refresh_tokens",
                    "direcciones",
                    "producto_ingredientes","producto_categorias","productos",
                    "ingredientes","categorias",
                    "usuarios",
                    "roles",
                    "estados_pedido",
                    "formas_pago",
                ]
                if t in table_names
            )
            if joined:
                await conn.exec_driver_sql(f"TRUNCATE {joined} RESTART IDENTITY CASCADE")


@pytest_asyncio.fixture(autouse=True)
async def clean_tables(db_engine):
    await _truncate_all(db_engine)
    yield
    await _truncate_all(db_engine)



