from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient

from app.core.config import get_settings
from app.core.database import reset_database_state
from app.core.rate_limit import limiter
from app.core.security import create_access_token, hash_password
from app.core.uow import UnitOfWork
from app.main import create_app
from app.modules.direcciones.model import DireccionEntrega
from app.modules.ingredientes.model import Ingrediente
from app.modules.pagos.model import FormaPago
from app.modules.pedidos.model import EstadoPedido
from app.modules.productos.model import Producto, ProductoIngrediente
from app.modules.usuarios.model import Rol, Usuario, UsuarioRol
from app.shared.repositories.base import BaseRepository


PEDIDOS_BASE = "/api/v1/pedidos"

ESTADOS_PEDIDO = (
    ("PENDIENTE", "Pendiente de pago", 1, False),
    ("CONFIRMADO", "Confirmado", 2, False),
    ("EN_PREPARACION", "En preparacion", 3, False),
    ("ENVIADO", "Enviado", 4, False),
    ("ENTREGADO", "Entregado", 5, True),
    ("CANCELADO", "Cancelado", 6, True),
)

FORMAS_PAGO = (
    ("MERCADOPAGO", "MercadoPago"),
    ("EFECTIVO", "Efectivo"),
    ("TRANSFERENCIA", "Transferencia"),
)


@pytest.fixture
def pedidos_app(monkeypatch, settings):
    monkeypatch.setenv("DATABASE_URL", settings.TEST_DATABASE_URL)
    monkeypatch.setenv("SECRET_KEY", settings.SECRET_KEY)
    monkeypatch.setenv("CORS_ORIGINS", "http://localhost:5173")
    monkeypatch.setenv("ACCESS_TOKEN_EXPIRE_MINUTES", "30")
    monkeypatch.setenv("REFRESH_TOKEN_EXPIRE_DAYS", "7")
    get_settings.cache_clear()
    reset_database_state()
    limiter.reset()
    try:
        yield create_app()
    finally:
        limiter.reset()


def make_client(app, ip: str = "127.0.0.1") -> AsyncClient:
    transport = ASGITransport(app=app, raise_app_exceptions=False, client=(ip, 12345))
    return AsyncClient(transport=transport, base_url="http://test")


@pytest_asyncio.fixture
async def client(pedidos_app):
    async with make_client(pedidos_app) as api_client:
        yield api_client


def auth_headers(user_id: int, email: str, roles: tuple[str, ...] = ("CLIENT",)) -> dict[str, str]:
    token = create_access_token(subject=str(user_id), email=email, roles=list(roles))
    return {"Authorization": f"Bearer {token}"}


async def seed_catalogs(session_factory=None) -> None:
    """Seed estados_pedido and formas_pago cleared by the truncation fixture."""
    async with UnitOfWork(session_factory) as uow:
        estados = BaseRepository(uow.session, EstadoPedido)
        for codigo, descripcion, orden, es_terminal in ESTADOS_PEDIDO:
            if await estados.get_by_id(codigo) is None:
                await estados.create(
                    EstadoPedido(codigo=codigo, descripcion=descripcion, orden=orden, es_terminal=es_terminal)
                )
        formas = BaseRepository(uow.session, FormaPago)
        for codigo, descripcion in FORMAS_PAGO:
            if await formas.get_by_id(codigo) is None:
                await formas.create(FormaPago(codigo=codigo, descripcion=descripcion, habilitado=True))


async def seed_pedido_user(
    *,
    email: str,
    roles: tuple[str, ...] = ("CLIENT",),
    session_factory=None,
) -> int:
    async with UnitOfWork(session_factory) as uow:
        for codigo in roles:
            if await uow.roles.get_by_id(codigo) is None:
                await uow.roles.create(Rol(codigo=codigo, descripcion=codigo))
        user = await uow.usuarios.create(
            Usuario(
                nombre="Pedido",
                apellido="Tester",
                email=email,
                password_hash=hash_password("Secret123"),
            )
        )
        for codigo in roles:
            await uow.usuarios_roles.create(UsuarioRol(usuario_id=user.id, rol_codigo=codigo))
        return user.id


async def create_address(
    usuario_id: int,
    *,
    calle: str = "Av. Siempre Viva",
    numero: str = "742",
    piso_departamento: str | None = "2B",
    ciudad: str = "Springfield",
    codigo_postal: str = "1234",
    es_principal: bool = True,
    session_factory=None,
) -> DireccionEntrega:
    async with UnitOfWork(session_factory) as uow:
        return await uow.direcciones.create(
            DireccionEntrega(
                usuario_id=usuario_id,
                calle=calle,
                numero=numero,
                piso_departamento=piso_departamento,
                ciudad=ciudad,
                codigo_postal=codigo_postal,
                es_principal=es_principal,
            )
        )


async def create_ingredient(
    nombre: str,
    *,
    es_alergeno: bool = False,
    session_factory=None,
) -> Ingrediente:
    async with UnitOfWork(session_factory) as uow:
        return await uow.ingredientes.create(Ingrediente(nombre=nombre, es_alergeno=es_alergeno))


async def create_product(
    nombre: str,
    *,
    precio: str = "100.00",
    stock: int = 10,
    disponible: bool = True,
    deleted: bool = False,
    ingredientes: tuple[tuple[int, bool], ...] = (),
    session_factory=None,
) -> Producto:
    async with UnitOfWork(session_factory) as uow:
        producto = Producto(
            nombre=nombre,
            descripcion=f"Descripcion de {nombre}",
            imagen_url="https://example.com/producto.png",
            precio_base=Decimal(precio),
            stock_cantidad=stock,
            disponible=disponible,
        )
        if deleted:
            producto.deleted_at = datetime.now(timezone.utc)
        created = await uow.productos.create(producto)
        for ingrediente_id, es_removible in ingredientes:
            await uow.producto_ingredientes.create(
                ProductoIngrediente(
                    producto_id=created.id,
                    ingrediente_id=ingrediente_id,
                    es_removible=es_removible,
                )
            )
        return created
