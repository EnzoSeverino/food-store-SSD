from __future__ import annotations

import asyncio
import os
import sys

from sqlalchemy import text

from app.core.config import get_settings
from app.core.database import create_engine, create_session_factory
from app.core.security import hash_password
from app.core.uow import UnitOfWork


ROLES = [
    ("ADMIN", "Administrador"),
    ("STOCK", "Gestor de stock"),
    ("PEDIDOS", "Gestor de pedidos"),
    ("CLIENT", "Cliente"),
]

ESTADOS_PEDIDO = [
    ("PENDIENTE", "Pedido creado, pago pendiente", 1, False),
    ("CONFIRMADO", "Pago procesado y confirmado", 2, False),
    ("EN_PREP", "En preparacion en cocina", 3, False),
    ("EN_CAMINO", "Despachado al cliente", 4, False),
    ("ENTREGADO", "Entrega confirmada", 5, True),
    ("CANCELADO", "Pedido cancelado", 6, True),
]

FORMAS_PAGO = [
    ("MERCADOPAGO", "MercadoPago", True),
    ("EFECTIVO", "Efectivo", True),
    ("TRANSFERENCIA", "Transferencia", True),
]


def _require_admin_env() -> tuple[str, str, str]:
    missing = [name for name in ("ADMIN_EMAIL", "ADMIN_PASSWORD", "ADMIN_NOMBRE") if not os.getenv(name)]
    if missing:
        raise SystemExit(f"Missing required environment variable: {missing[0]}")
    email = os.environ["ADMIN_EMAIL"].strip().lower()
    password = os.environ["ADMIN_PASSWORD"]
    nombre = os.environ["ADMIN_NOMBRE"].strip()
    if not email or not password or not nombre:
        # identify which is empty
        for name, val in ("ADMIN_EMAIL", email), ("ADMIN_PASSWORD", password), ("ADMIN_NOMBRE", nombre):
            if not val:
                raise SystemExit(f"Missing required environment variable: {name}")
    return email, password, nombre


async def seed() -> None:
    get_settings()  # validates DATABASE_URL/SECRET_KEY etc.
    admin_email, admin_password, admin_nombre = _require_admin_env()

    # Use a dedicated engine/session factory for the seed run.
    engine = create_engine()
    session_factory = create_session_factory(engine)
    try:
        async with UnitOfWork(session_factory) as uow:
            for codigo, descripcion in ROLES:
                await uow.session.execute(
                    text(
                        """
                        INSERT INTO roles (codigo, descripcion, created_at, updated_at)
                        VALUES (:codigo, :descripcion, now(), now())
                        ON CONFLICT (codigo) DO NOTHING
                        """
                    ),
                    {"codigo": codigo, "descripcion": descripcion},
                )

            for codigo, descripcion, orden, es_terminal in ESTADOS_PEDIDO:
                await uow.session.execute(
                    text(
                        """
                        INSERT INTO estados_pedido (codigo, descripcion, orden, es_terminal)
                        VALUES (:codigo, :descripcion, :orden, :es_terminal)
                        ON CONFLICT (codigo) DO NOTHING
                        """
                    ),
                    {
                        "codigo": codigo,
                        "descripcion": descripcion,
                        "orden": orden,
                        "es_terminal": es_terminal,
                    },
                )

            for codigo, descripcion, habilitado in FORMAS_PAGO:
                await uow.session.execute(
                    text(
                        """
                        INSERT INTO formas_pago (codigo, descripcion, habilitado)
                        VALUES (:codigo, :descripcion, :habilitado)
                        ON CONFLICT (codigo) DO NOTHING
                        """
                    ),
                    {"codigo": codigo, "descripcion": descripcion, "habilitado": habilitado},
                )

        # Admin creation in its own transaction/context to keep logic clear.
        async with UnitOfWork(session_factory) as uow:
            existing = await uow.session.execute(
                text("SELECT id FROM usuarios WHERE email = :email"),
                {"email": admin_email},
            )
            row = existing.first()
            if row is None:
                password_hash = hash_password(admin_password)
                await uow.session.execute(
                    text(
                        """
                        INSERT INTO usuarios (nombre, apellido, email, password_hash, activo, created_at, updated_at)
                        VALUES (:nombre, :apellido, :email, :password_hash, true, now(), now())
                        """
                    ),
                    {
                        "nombre": admin_nombre,
                        "apellido": "Sistema",
                        "email": admin_email,
                        "password_hash": password_hash,
                    },
                )
                user_id = (
                    await uow.session.execute(text("SELECT id FROM usuarios WHERE email = :email"), {"email": admin_email})
                ).scalar_one()
                await uow.session.execute(
                    text(
                        """
                        INSERT INTO usuarios_roles (usuario_id, rol_codigo, asignado_por_id, created_at, updated_at)
                        VALUES (:usuario_id, 'ADMIN', NULL, now(), now())
                        ON CONFLICT (usuario_id, rol_codigo) DO NOTHING
                        """
                    ),
                    {"usuario_id": user_id},
                )
            # if exists: do NOT alter password or roles
    finally:
        await engine.dispose()


def main() -> None:
    if sys.platform == "win32":
        asyncio.run(seed(), loop_factory=asyncio.SelectorEventLoop)
    else:
        asyncio.run(seed())


if __name__ == "__main__":
    main()
