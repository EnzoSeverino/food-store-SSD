"""Isolated FastAPI server harness for Playwright E2E tests.

Strictly validates and runs exclusively against ``TEST_DATABASE_URL`` (never the
development ``DATABASE_URL``). Exposes ``/__e2e__/*`` control routes only on
this test app instance and overrides the MercadoPago gateway with an in-memory
deterministic double so checkout, card payment creation, HMAC-signed webhooks,
and polling can be exercised end-to-end without external network calls.

Usage (from ``backend/``):
    python -m tests.e2e_server
"""

from __future__ import annotations

import asyncio
import os
import subprocess
import sys
from dataclasses import replace
from decimal import Decimal
from pathlib import Path
from typing import Any

import uvicorn
from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.engine import make_url

BACKEND_DIR = Path(__file__).resolve().parents[1]

# psycopg async requires a selector-based event loop on Windows.
if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())


def _normalize_pg_url(raw_url: str) -> str:
    url = raw_url.strip()
    if url.startswith("postgresql+psycopg://"):
        return url
    if url.startswith("postgresql://"):
        return "postgresql+psycopg://" + url[len("postgresql://") :]
    if url.startswith("postgres://"):
        return "postgresql+psycopg://" + url[len("postgres://") :]
    return url


def _database_identity(raw_url: str) -> tuple[str | None, str | None, int | None, str | None]:
    parsed = make_url(_normalize_pg_url(raw_url))
    return (parsed.username, parsed.host, parsed.port, parsed.database)


def _configure_isolated_test_env() -> str:
    from app.core.config import Settings, get_settings

    get_settings.cache_clear()
    base_settings = Settings()
    raw_test_url = base_settings.TEST_DATABASE_URL.strip()
    if not raw_test_url:
        raise SystemExit("TEST_DATABASE_URL must be configured in backend/.env for E2E tests.")

    test_url = _normalize_pg_url(raw_test_url)
    dev_url = _normalize_pg_url(base_settings.DATABASE_URL)

    if _database_identity(test_url) == _database_identity(dev_url):
        raise SystemExit(
            "Refusing to start E2E server: TEST_DATABASE_URL points to the same database as DATABASE_URL."
        )

    webhook_secret = os.environ.get("E2E_WEBHOOK_SECRET", "e2e-webhook-secret-v2")
    frontend_origin = os.environ.get("E2E_FRONTEND_ORIGIN", "http://localhost:15173")

    os.environ["DATABASE_URL"] = test_url
    os.environ["ENVIRONMENT"] = "test"
    os.environ["BCRYPT_ROUNDS"] = "4"
    os.environ["COOKIE_SECURE"] = "false"
    os.environ["COOKIE_SAMESITE"] = "lax"
    os.environ["MP_WEBHOOK_SECRET"] = webhook_secret
    os.environ["MP_ACCESS_TOKEN"] = ""
    os.environ["MP_NOTIFICATION_URL"] = ""
    os.environ["CORS_ORIGINS"] = frontend_origin
    os.environ["RATE_LIMIT_DEFAULT"] = "2000/minute"

    get_settings.cache_clear()
    return test_url


def _run_migrations(test_url: str) -> None:
    env = os.environ.copy()
    env["DATABASE_URL"] = test_url
    subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=BACKEND_DIR,
        env=env,
        check=True,
    )


class E2EMercadoPagoGateway:
    """Deterministic in-memory MercadoPago Orders API double for E2E flows."""

    def __init__(self) -> None:
        self._counter = 0
        self._orders: dict[str, Any] = {}
        self._payments: dict[str, Any] = {}

    def reset(self) -> None:
        self._counter = 0
        self._orders.clear()
        self._payments.clear()

    def approve_order(self, order_id: str) -> bool:
        existing = self._orders.get(order_id)
        if existing is None:
            return False
        self._orders[order_id] = replace(
            existing,
            status="approved",
            status_detail="accredited",
            raw_status="processed",
        )
        return True

    def register_payment(self, payment_id: str, pedido_id: int, monto: Decimal, status: str = "approved") -> None:
        from app.modules.pagos.gateway import MercadoPagoOrderResult

        self._payments[payment_id] = MercadoPagoOrderResult(
            id=payment_id,
            status=status,
            status_detail="accredited" if status == "approved" else "pending_waiting_payment",
            external_reference=str(pedido_id),
            monto=monto,
            raw_status=status,
        )

    async def crear_orden(
        self,
        *,
        pedido_id: int,
        monto: Decimal,
        idempotency_key: str,
        card_token: str,
        payment_method_id: str,
        installments: int,
        issuer_id: str | None,
        payer_email: str,
        payment_type_id: str = "credit_card",
    ):
        from app.modules.pagos.gateway import MercadoPagoOrderResult

        del idempotency_key, card_token, payment_method_id, installments, issuer_id, payer_email, payment_type_id
        self._counter += 1
        order_id = f"E2E-ORD-{self._counter}"
        result = MercadoPagoOrderResult(
            id=order_id,
            status="pending",
            status_detail="pending_waiting_payment",
            external_reference=str(pedido_id),
            monto=monto,
            raw_status="pending",
        )
        self._orders[order_id] = result
        return result

    async def obtener_orden(self, order_id: str):
        return self._orders.get(order_id)

    async def crear_preferencia(
        self,
        *,
        pedido_id: int,
        items: list[dict[str, Any]],
        costo_envio: Decimal,
        payer_email: str,
        back_url: str,
    ):
        from app.modules.pagos.gateway import MercadoPagoPreferenceResult

        del items, costo_envio, payer_email
        self._counter += 1
        pref_id = f"E2E-PREF-{self._counter}"
        return MercadoPagoPreferenceResult(
            id=pref_id,
            init_point=f"{back_url}?preference_id={pref_id}",
            sandbox_init_point=f"{back_url}?preference_id={pref_id}",
        )

    async def obtener_pago(self, payment_id: str):
        return self._payments.get(payment_id)

    async def buscar_ultimo_pago_por_referencia(self, external_reference: str):
        matches = [
            payment
            for payment in self._payments.values()
            if payment.external_reference == external_reference
        ]
        if not matches:
            return None
        for payment in reversed(matches):
            if payment.status == "approved":
                return payment
        return matches[-1]


async def _reset_and_seed_database() -> dict[str, Any]:
    from app.core.security import hash_password
    from app.core.uow import UnitOfWork
    from app.db.seed import ESTADOS_PEDIDO, FORMAS_PAGO, ROLES
    from app.modules.categorias.model import Categoria
    from app.modules.configuracion.model import Configuracion
    from app.modules.ingredientes.model import Ingrediente
    from app.modules.productos.model import Producto, ProductoCategoria, ProductoIngrediente
    from app.modules.usuarios.model import Usuario, UsuarioRol
    from tests.conftest import DELETE_ORDER

    async with UnitOfWork() as uow:
        for table in DELETE_ORDER:
            await uow.session.execute(text(f'DELETE FROM "{table}"'))
        sequences = (
            await uow.session.execute(
                text("SELECT sequencename FROM pg_sequences WHERE schemaname = 'public'")
            )
        ).scalars().all()
        for sequence in sequences:
            await uow.session.execute(text(f'ALTER SEQUENCE "{sequence}" RESTART WITH 1'))

        for codigo, descripcion in ROLES:
            await uow.session.execute(
                text(
                    """
                    INSERT INTO roles (codigo, descripcion, created_at, updated_at)
                    VALUES (:codigo, :descripcion, now(), now())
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
                    """
                ),
                {"codigo": codigo, "descripcion": descripcion, "habilitado": habilitado},
            )

        config_rows = [
            Configuracion(clave="costo_envio", valor="500.00"),
            Configuracion(clave="horario_atencion", valor="Lun a Dom 11:00 a 23:00"),
            Configuracion(clave="zona_entrega", valor="Centro y alrededores"),
            Configuracion(clave="mensaje_sistema", valor="Bienvenidos a Food Store E2E"),
        ]
        for cfg in config_rows:
            uow.session.add(cfg)

        admin_user = Usuario(
            nombre="Admin",
            apellido="E2E",
            email="admin@example.com",
            password_hash=hash_password("AdminPass123!"),
            activo=True,
        )
        pedidos_user = Usuario(
            nombre="Operador",
            apellido="Pedidos",
            email="pedidos@example.com",
            password_hash=hash_password("PedidosPass123!"),
            activo=True,
        )
        client_user = Usuario(
            nombre="Cliente",
            apellido="Prueba",
            email="client@example.com",
            password_hash=hash_password("ClientPass123!"),
            activo=True,
        )
        uow.session.add_all([admin_user, pedidos_user, client_user])
        await uow.session.flush()

        assert admin_user.id is not None
        assert pedidos_user.id is not None
        assert client_user.id is not None

        uow.session.add_all(
            [
                UsuarioRol(usuario_id=admin_user.id, rol_codigo="ADMIN", asignado_por_id=None),
                UsuarioRol(usuario_id=pedidos_user.id, rol_codigo="PEDIDOS", asignado_por_id=admin_user.id),
                UsuarioRol(usuario_id=client_user.id, rol_codigo="CLIENT", asignado_por_id=admin_user.id),
            ]
        )

        cat_burgers = Categoria(nombre="Hamburguesas")
        cat_drinks = Categoria(nombre="Bebidas")
        uow.session.add_all([cat_burgers, cat_drinks])

        ing_cebolla = Ingrediente(nombre="Cebolla", es_alergeno=False)
        ing_mani = Ingrediente(nombre="Maní", es_alergeno=True)
        ing_carne = Ingrediente(nombre="Carne", es_alergeno=False)
        uow.session.add_all([ing_cebolla, ing_mani, ing_carne])
        await uow.session.flush()

        assert cat_burgers.id is not None and cat_drinks.id is not None
        assert ing_cebolla.id is not None and ing_mani.id is not None and ing_carne.id is not None

        prod_clasica = Producto(
            nombre="Burger Clasica",
            descripcion="Carne a la parrilla con cebolla fresca en pan brioche.",
            imagen_url="https://images.example.com/burger-clasica.jpg",
            precio_base=Decimal("4500.00"),
            stock_cantidad=10,
            disponible=True,
        )
        prod_satay = Producto(
            nombre="Burger Satay",
            descripcion="Hamburguesa gourmet con salsa de maní tostado.",
            imagen_url="https://images.example.com/burger-satay.jpg",
            precio_base=Decimal("5200.00"),
            stock_cantidad=10,
            disponible=True,
        )
        prod_limonada = Producto(
            nombre="Limonada",
            descripcion="Limonada fresca casera con menta.",
            imagen_url="https://images.example.com/limonada.jpg",
            precio_base=Decimal("1800.00"),
            stock_cantidad=15,
            disponible=True,
        )
        uow.session.add_all([prod_clasica, prod_satay, prod_limonada])
        await uow.session.flush()

        assert prod_clasica.id is not None and prod_satay.id is not None and prod_limonada.id is not None

        uow.session.add_all(
            [
                ProductoCategoria(producto_id=prod_clasica.id, categoria_id=cat_burgers.id, es_principal=True),
                ProductoCategoria(producto_id=prod_satay.id, categoria_id=cat_burgers.id, es_principal=True),
                ProductoCategoria(producto_id=prod_limonada.id, categoria_id=cat_drinks.id, es_principal=True),
                ProductoIngrediente(producto_id=prod_clasica.id, ingrediente_id=ing_cebolla.id, es_removible=True),
                ProductoIngrediente(producto_id=prod_clasica.id, ingrediente_id=ing_carne.id, es_removible=False),
                ProductoIngrediente(producto_id=prod_satay.id, ingrediente_id=ing_mani.id, es_removible=True),
                ProductoIngrediente(producto_id=prod_satay.id, ingrediente_id=ing_carne.id, es_removible=False),
            ]
        )

        return {
            "users": {
                "admin": {"id": admin_user.id, "email": admin_user.email, "password": "AdminPass123!"},
                "pedidos": {"id": pedidos_user.id, "email": pedidos_user.email, "password": "PedidosPass123!"},
                "client": {"id": client_user.id, "email": client_user.email, "password": "ClientPass123!"},
            },
            "categorias": {
                "hamburguesas": {"id": cat_burgers.id, "nombre": cat_burgers.nombre},
                "bebidas": {"id": cat_drinks.id, "nombre": cat_drinks.nombre},
            },
            "ingredientes": {
                "cebolla": {"id": ing_cebolla.id, "nombre": ing_cebolla.nombre},
                "mani": {"id": ing_mani.id, "nombre": ing_mani.nombre},
                "carne": {"id": ing_carne.id, "nombre": ing_carne.nombre},
            },
            "productos": {
                "burger_clasica": {"id": prod_clasica.id, "nombre": prod_clasica.nombre, "precio_base": 4500.0},
                "burger_satay": {"id": prod_satay.id, "nombre": prod_satay.nombre, "precio_base": 5200.0},
                "limonada": {"id": prod_limonada.id, "nombre": prod_limonada.nombre, "precio_base": 1800.0},
            },
        }


def build_e2e_app():
    from app.core.rate_limit import limiter
    from app.main import create_app
    from app.modules.pagos.gateway import get_mercadopago_gateway

    app = create_app()
    gateway = E2EMercadoPagoGateway()
    app.dependency_overrides[get_mercadopago_gateway] = lambda: gateway

    @app.post("/__e2e__/reset", include_in_schema=False)
    async def e2e_reset() -> dict[str, Any]:
        limiter.reset()
        gateway.reset()
        return await _reset_and_seed_database()

    @app.post("/__e2e__/mp/orders/{order_id}/approve", include_in_schema=False)
    async def e2e_approve_order(order_id: str) -> dict[str, str]:
        if not gateway.approve_order(order_id):
            raise HTTPException(status_code=404, detail=f"Unknown E2E order: {order_id}")
        return {"order_id": order_id, "status": "approved"}

    return app


def main() -> None:
    test_url = _configure_isolated_test_env()
    _run_migrations(test_url)

    app = build_e2e_app()
    host = os.environ.get("E2E_HOST", "127.0.0.1")
    port = int(os.environ.get("E2E_PORT", "18000"))

    config = uvicorn.Config(app=app, host=host, port=port, log_level="warning")
    server = uvicorn.Server(config)

    if sys.platform == "win32":
        asyncio.run(server.serve(), loop_factory=asyncio.SelectorEventLoop)
    else:
        asyncio.run(server.serve())


if __name__ == "__main__":
    main()
