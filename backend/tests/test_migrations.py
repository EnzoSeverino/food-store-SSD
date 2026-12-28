"""CE-04/CE-05 verification: the migration chain and seed run on a clean database.

Provisions a throwaway database (derived from ``TEST_DATABASE_URL``), then
exercises the exact clean-machine sequence an evaluator would run:
``alembic upgrade head`` -> ``python -m app.db.seed`` (twice, idempotency) ->
``alembic downgrade -1`` -> ``alembic upgrade head``. The throwaway database
is dropped afterwards. The test self-skips when the configured database user
cannot create databases.
"""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

import psycopg
import pytest

from app.core.config import Settings

BACKEND_DIR = Path(__file__).resolve().parents[1]

CHECK_DATABASE = "foodstore_migration_check"
MAINTENANCE_DATABASE = "postgres"

# Mirrors the table set cleaned by tests/conftest.py (DELETE_ORDER): the full
# schema created by the Alembic revisions, head being `e1f2a3b4c5d6`.
EXPECTED_TABLES = {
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
}

SEED_ADMIN_EMAIL = "admin-check@foodstore.local"
SEED_ADMIN_PASSWORD = "Admin1234!"
SEED_ADMIN_NOMBRE = "Admin Check"

EXPECTED_REFERENCE_COUNTS = (4, 6, 4, 1)

EXPECTED_FORMAS_PAGO_BEFORE_SEED = {
    "TARJETA": True,
}

EXPECTED_FORMAS_PAGO_HEAD = {
    "MERCADOPAGO": True,
    "TARJETA": True,
    "EFECTIVO": True,
    "TRANSFERENCIA": False,
}

EXPECTED_FORMAS_PAGO_PREVIOUS = {
    "MERCADOPAGO": True,
    "EFECTIVO": True,
    "TRANSFERENCIA": True,
}


def _plain_dsn(url: str) -> str:
    return url.replace("postgresql+psycopg://", "postgresql://")


def _with_database(dsn: str, database: str) -> str:
    prefix, _, tail = dsn.rpartition("/")
    query = ""
    if "?" in tail:
        tail, _, query_string = tail.partition("?")
        query = f"?{query_string}"
    assert tail, f"TEST_DATABASE_URL has no database segment: {dsn!r}"
    return f"{prefix}/{database}{query}"


def _run_subprocess(command: list[str], env: dict[str, str]) -> None:
    result = subprocess.run(
        command,
        cwd=BACKEND_DIR,
        env=env,
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, (
        f"`{' '.join(command)}` failed with exit code {result.returncode}:\n"
        f"stdout:\n{result.stdout}\nstderr:\n{result.stderr}"
    )


def _subprocess_env(settings: Settings, check_dsn: str) -> dict[str, str]:
    env = os.environ.copy()
    env["DATABASE_URL"] = check_dsn
    env["SECRET_KEY"] = settings.SECRET_KEY
    env["ADMIN_EMAIL"] = SEED_ADMIN_EMAIL
    env["ADMIN_PASSWORD"] = SEED_ADMIN_PASSWORD
    env["ADMIN_NOMBRE"] = SEED_ADMIN_NOMBRE
    return env


async def _execute(maintenance_dsn: str, statements: tuple[str, ...]) -> None:
    async with await psycopg.AsyncConnection.connect(maintenance_dsn, autocommit=True) as conn:
        async with conn.cursor() as cursor:
            for statement in statements:
                await cursor.execute(statement)


async def _provision_check_database(maintenance_dsn: str) -> None:
    await _execute(
        maintenance_dsn,
        (
            f'DROP DATABASE IF EXISTS "{CHECK_DATABASE}" WITH (FORCE)',
            f'CREATE DATABASE "{CHECK_DATABASE}"',
        ),
    )


async def _drop_check_database(maintenance_dsn: str) -> None:
    await _execute(maintenance_dsn, (f'DROP DATABASE IF EXISTS "{CHECK_DATABASE}" WITH (FORCE)',))


async def _public_tables(check_dsn: str) -> set[str]:
    async with await psycopg.AsyncConnection.connect(check_dsn, autocommit=True) as conn:
        async with conn.cursor() as cursor:
            await cursor.execute(
                "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'"
            )
            rows = await cursor.fetchall()
    return {row[0] for row in rows}


async def _reference_counts(check_dsn: str) -> tuple[int, int, int, int]:
    async with await psycopg.AsyncConnection.connect(check_dsn, autocommit=True) as conn:
        async with conn.cursor() as cursor:
            await cursor.execute(
                """
                SELECT
                  (SELECT COUNT(*) FROM roles) AS roles,
                  (SELECT COUNT(*) FROM estados_pedido) AS estados,
                  (SELECT COUNT(*) FROM formas_pago) AS formas_pago,
                  (SELECT COUNT(*) FROM usuarios u
                     JOIN usuarios_roles ur ON ur.usuario_id = u.id
                    WHERE u.email = %s AND ur.rol_codigo = 'ADMIN') AS admin
                """,
                (SEED_ADMIN_EMAIL,),
            )
            row = await cursor.fetchone()
    assert row is not None
    return (row[0], row[1], row[2], row[3])


async def _formas_pago_flags(check_dsn: str) -> dict[str, bool]:
    async with await psycopg.AsyncConnection.connect(check_dsn, autocommit=True) as conn:
        async with conn.cursor() as cursor:
            await cursor.execute("SELECT codigo, habilitado FROM formas_pago")
            rows = await cursor.fetchall()
    return {row[0]: bool(row[1]) for row in rows}


async def _schema_snapshot(check_dsn: str) -> tuple[int, str, str, bool, bool]:
    async with await psycopg.AsyncConnection.connect(check_dsn, autocommit=True) as conn:
        async with conn.cursor() as cursor:
            await cursor.execute(
                """
                SELECT character_maximum_length, is_nullable
                FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'usuarios' AND column_name = 'password_hash'
                """
            )
            pw_len, pw_nullable = await cursor.fetchone()
            await cursor.execute(
                """
                SELECT udt_name
                FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'detalles_pedido' AND column_name = 'personalizacion'
                """
            )
            pers_type = (await cursor.fetchone())[0]
            await cursor.execute(
                """
                SELECT EXISTS (
                    SELECT 1 FROM pg_indexes
                    WHERE schemaname = 'public' AND indexname = 'ix_pedidos_direccion_id'
                )
                """
            )
            has_idx = bool((await cursor.fetchone())[0])
            await cursor.execute(
                """
                SELECT EXISTS (
                    SELECT 1 FROM pg_indexes
                    WHERE schemaname = 'public' AND indexname = 'ix_usuarios_google_sub'
                )
                """
            )
            has_google_sub_idx = bool((await cursor.fetchone())[0])
    return (pw_len, pw_nullable, pers_type, has_idx, has_google_sub_idx)


async def test_clean_database_upgrade_seed_downgrade_roundtrip(settings: Settings) -> None:
    if not settings.TEST_DATABASE_URL:
        pytest.skip("TEST_DATABASE_URL is not configured")

    base_dsn = _plain_dsn(settings.TEST_DATABASE_URL)
    maintenance_dsn = _with_database(base_dsn, MAINTENANCE_DATABASE)
    check_dsn = _with_database(base_dsn, CHECK_DATABASE)

    try:
        await _provision_check_database(maintenance_dsn)
    except (psycopg.OperationalError, psycopg.ProgrammingError) as exc:
        pytest.skip(f"cannot provision throwaway database {CHECK_DATABASE!r}: {exc}")

    env = _subprocess_env(settings, check_dsn)
    drop_error: BaseException | None = None
    try:
        # 1. All migrations apply cleanly on an empty database (CE-04).
        _run_subprocess([sys.executable, "-m", "alembic", "upgrade", "head"], env)
        tables = await _public_tables(check_dsn)
        assert tables - {"alembic_version"} == EXPECTED_TABLES
        assert await _schema_snapshot(check_dsn) == (255, "YES", "_int8", True, True)
        assert await _formas_pago_flags(check_dsn) == EXPECTED_FORMAS_PAGO_BEFORE_SEED

        # 1b. Models and schema have zero drift (alembic check).
        _run_subprocess([sys.executable, "-m", "alembic", "check"], env)

        # 2. The seed populates reference data on the clean base (CE-05)...
        _run_subprocess([sys.executable, "-m", "app.db.seed"], env)
        first_counts = await _reference_counts(check_dsn)
        assert first_counts == EXPECTED_REFERENCE_COUNTS
        assert await _formas_pago_flags(check_dsn) == EXPECTED_FORMAS_PAGO_HEAD

        # ...and running it again changes nothing (idempotency).
        _run_subprocess([sys.executable, "-m", "app.db.seed"], env)
        second_counts = await _reference_counts(check_dsn)
        assert second_counts == first_counts

        # 3. The latest migration (`e1f2a3b4c5d6`) reverses (downgrade -1) and re-applies.
        _run_subprocess([sys.executable, "-m", "alembic", "downgrade", "-1"], env)
        tables = await _public_tables(check_dsn)
        assert tables - {"alembic_version"} == EXPECTED_TABLES
        assert await _schema_snapshot(check_dsn) == (255, "YES", "_int8", True, True)
        assert await _formas_pago_flags(check_dsn) == EXPECTED_FORMAS_PAGO_PREVIOUS

        _run_subprocess([sys.executable, "-m", "alembic", "upgrade", "head"], env)
        tables = await _public_tables(check_dsn)
        assert tables - {"alembic_version"} == EXPECTED_TABLES
        assert await _schema_snapshot(check_dsn) == (255, "YES", "_int8", True, True)
        assert await _formas_pago_flags(check_dsn) == EXPECTED_FORMAS_PAGO_HEAD
        _run_subprocess([sys.executable, "-m", "alembic", "check"], env)

        # 4. Full downgrade base -> upgrade head roundtrip (P2-11).
        _run_subprocess([sys.executable, "-m", "alembic", "downgrade", "base"], env)
        tables = await _public_tables(check_dsn)
        assert tables - {"alembic_version"} == set()

        _run_subprocess([sys.executable, "-m", "alembic", "upgrade", "head"], env)
        tables = await _public_tables(check_dsn)
        assert tables - {"alembic_version"} == EXPECTED_TABLES
        assert await _schema_snapshot(check_dsn) == (255, "YES", "_int8", True, True)
        assert await _formas_pago_flags(check_dsn) == EXPECTED_FORMAS_PAGO_BEFORE_SEED
        _run_subprocess([sys.executable, "-m", "alembic", "check"], env)
    finally:
        try:
            await _drop_check_database(maintenance_dsn)
        except Exception as exc:  # noqa: BLE001 - best-effort cleanup
            drop_error = exc
    if drop_error is not None:
        raise drop_error
