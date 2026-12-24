from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient

from app.core.config import get_settings
from app.core.rate_limit import limiter
from app.core.security import create_access_token
from app.core.uow import UnitOfWork
from app.main import create_app
from app.modules.pagos.model import FormaPago
from app.modules.pedidos.model import DetallePedido, EstadoPedido, Pedido
from app.modules.productos.model import Producto
from app.modules.usuarios.model import Rol, Usuario, UsuarioRol
from tests.support import TEST_PASSWORD_HASH


METRICAS_BASE = "/api/v1/admin/metricas"

ESTADOS_PEDIDO = (
    ("PENDIENTE", "Pedido creado, pago pendiente", 1, False),
    ("CONFIRMADO", "Pago procesado y confirmado", 2, False),
    ("EN_PREP", "En preparacion en cocina", 3, False),
    ("EN_CAMINO", "Despachado al cliente", 4, False),
    ("ENTREGADO", "Entrega confirmada", 5, True),
    ("CANCELADO", "Pedido cancelado", 6, True),
)

FORMAS_PAGO = (
    ("MERCADOPAGO", "MercadoPago"),
    ("EFECTIVO", "Efectivo"),
    ("TRANSFERENCIA", "Transferencia"),
)

ROLES = ("ADMIN", "STOCK", "PEDIDOS", "CLIENT")


@pytest.fixture
def metricas_app(monkeypatch, settings):
    monkeypatch.setenv("DATABASE_URL", settings.TEST_DATABASE_URL)
    monkeypatch.setenv("SECRET_KEY", settings.SECRET_KEY)
    monkeypatch.setenv("CORS_ORIGINS", "http://localhost:5173")
    monkeypatch.setenv("ACCESS_TOKEN_EXPIRE_MINUTES", "30")
    monkeypatch.setenv("REFRESH_TOKEN_EXPIRE_DAYS", "7")
    get_settings.cache_clear()
    limiter.reset()
    try:
        yield create_app()
    finally:
        limiter.reset()


def make_client(app, ip: str = "127.0.0.1") -> AsyncClient:
    transport = ASGITransport(app=app, raise_app_exceptions=False, client=(ip, 12345))
    return AsyncClient(transport=transport, base_url="http://test")


@pytest_asyncio.fixture
async def client(metricas_app, clean_tables):
    async with make_client(metricas_app) as api_client:
        yield api_client


def auth_headers(
    user_id: int,
    email: str,
    roles: tuple[str, ...] = ("ADMIN",),
) -> dict[str, str]:
    token = create_access_token(subject=str(user_id), email=email, roles=list(roles))
    return {"Authorization": f"Bearer {token}"}


async def seed_catalogs(*, session_factory=None) -> None:
    async with UnitOfWork(session_factory) as uow:
        for codigo, descripcion, orden, es_terminal in ESTADOS_PEDIDO:
            if await uow.estados_pedido.get_by_id(codigo) is None:
                await uow.estados_pedido.create(
                    EstadoPedido(
                        codigo=codigo,
                        descripcion=descripcion,
                        orden=orden,
                        es_terminal=es_terminal,
                    )
                )
        for codigo, descripcion in FORMAS_PAGO:
            if await uow.formas_pago.get_by_id(codigo) is None:
                await uow.formas_pago.create(FormaPago(codigo=codigo, descripcion=descripcion))
        for codigo in ROLES:
            if await uow.roles.get_by_id(codigo) is None:
                await uow.roles.create(Rol(codigo=codigo, descripcion=codigo))


async def seed_user(
    *,
    email: str,
    roles: tuple[str, ...] = ("CLIENT",),
    activo: bool = True,
    deleted: bool = False,
    created_at: datetime | None = None,
    nombre: str = "Metric",
    apellido: str = "Tester",
    session_factory=None,
) -> int:
    async with UnitOfWork(session_factory) as uow:
        for codigo in roles:
            if await uow.roles.get_by_id(codigo) is None:
                await uow.roles.create(Rol(codigo=codigo, descripcion=codigo))
        user = Usuario(
            nombre=nombre,
            apellido=apellido,
            email=email,
            password_hash=TEST_PASSWORD_HASH,
            activo=activo,
            deleted_at=datetime.now(timezone.utc) if deleted else None,
        )
        if created_at is not None:
            user.created_at = created_at
        created = await uow.usuarios.create(user)
        for codigo in roles:
            await uow.usuarios_roles.create(UsuarioRol(usuario_id=created.id, rol_codigo=codigo))
        return created.id


async def create_product(
    nombre: str,
    *,
    precio: str | Decimal = "100.00",
    stock: int = 10,
    disponible: bool = True,
    deleted: bool = False,
    session_factory=None,
) -> Producto:
    async with UnitOfWork(session_factory) as uow:
        producto = Producto(
            nombre=nombre,
            descripcion=f"Descripcion de {nombre}",
            imagen_url="https://example.com/producto.png",
            precio_base=Decimal(str(precio)),
            stock_cantidad=stock,
            disponible=disponible,
        )
        if deleted:
            producto.deleted_at = datetime.now(timezone.utc)
        return await uow.productos.create(producto)


async def update_product(
    producto_id: int,
    *,
    nombre: str | None = None,
    precio: str | Decimal | None = None,
    deleted: bool = False,
    session_factory=None,
) -> Producto:
    async with UnitOfWork(session_factory) as uow:
        producto = await uow.productos.get_by_id(producto_id, incluir_eliminados=True)
        assert producto is not None
        changes: dict[str, Any] = {}
        if nombre is not None:
            changes["nombre"] = nombre
        if precio is not None:
            changes["precio_base"] = Decimal(str(precio))
        if deleted:
            changes["deleted_at"] = datetime.now(timezone.utc)
        return await uow.productos.update(producto, changes)


async def create_order(
    usuario_id: int,
    *,
    estado: str = "ENTREGADO",
    lines: Sequence[dict[str, Any]] = (),
    total: str | Decimal | None = None,
    created_at: datetime | None = None,
    forma_pago_codigo: str = "EFECTIVO",
    session_factory=None,
) -> Pedido:
    """Create an order with snapshot detail lines and explicit creation time."""
    async with UnitOfWork(session_factory) as uow:
        prepared_lines: list[DetallePedido] = []
        computed_total = Decimal("0.00")
        for line in lines:
            producto_id = int(line["producto_id"])
            cantidad = int(line.get("cantidad", 1))
            producto = await uow.productos.get_by_id(producto_id, incluir_eliminados=True)
            assert producto is not None
            nombre_snapshot = str(line.get("nombre_snapshot", producto.nombre))
            precio_snapshot = Decimal(
                str(line.get("precio_snapshot", producto.precio_base))
            )
            computed_total += precio_snapshot * cantidad
            prepared_lines.append(
                DetallePedido(
                    pedido_id=0,
                    producto_id=producto_id,
                    nombre_snapshot=nombre_snapshot,
                    precio_snapshot=precio_snapshot,
                    cantidad=cantidad,
                )
            )

        pedido = Pedido(
            usuario_id=usuario_id,
            estado_codigo=estado,
            forma_pago_codigo=forma_pago_codigo,
            direccion_id=None,
            direccion_snapshot={
                "direccion_id": 1,
                "calle": "Av. Siempre Viva",
                "numero": "742",
                "piso_departamento": "2B",
                "ciudad": "Springfield",
                "codigo_postal": "1234",
            },
            notas=None,
            costo_envio=Decimal("0.00"),
            total=Decimal(str(total)) if total is not None else computed_total,
        )
        if created_at is not None:
            pedido.created_at = created_at
        created = await uow.pedidos.create(pedido)

        for detalle in prepared_lines:
            detalle.pedido_id = created.id
            await uow.detalles_pedido.create(detalle)

        return created
