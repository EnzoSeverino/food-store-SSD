from __future__ import annotations

from typing import Self

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_async_session_factory
from app.modules.admin.repository import AdminUsuarioRepository
from app.modules.categorias.model import Categoria
from app.modules.configuracion.repository import ConfiguracionRepository
from app.modules.direcciones.model import DireccionEntrega
from app.modules.direcciones.repository import DireccionRepository
from app.modules.ingredientes.model import Ingrediente
from app.modules.metricas.repository import MetricasRepository
from app.modules.pagos.model import FormaPago
from app.modules.pagos.repository import PagoRepository, WebhookEventRepository
from app.modules.pedidos.model import EstadoPedido
from app.modules.pedidos.repository import (
    DetallePedidoRepository,
    HistorialEstadoPedidoRepository,
    PedidoRepository,
)
from app.modules.productos.model import Producto, ProductoCategoria, ProductoIngrediente
from app.modules.productos.repository import ProductoRepository
from app.modules.refreshtokens.model import RefreshToken
from app.modules.usuarios.model import Rol, Usuario, UsuarioRol
from app.shared.repositories.base import BaseRepository


class UnitOfWork:
    def __init__(self, session_factory=None):
        self._session_factory = session_factory or get_async_session_factory()
        self.session: AsyncSession | None = None
        self.usuarios: BaseRepository[Usuario]
        self.admin_usuarios: AdminUsuarioRepository
        self.roles: BaseRepository[Rol]
        self.usuarios_roles: BaseRepository[UsuarioRol]
        self.refresh_tokens: BaseRepository[RefreshToken]
        self.estados_pedido: BaseRepository[EstadoPedido]
        self.formas_pago: BaseRepository[FormaPago]
        self.categorias: BaseRepository[Categoria]
        self.ingredientes: BaseRepository[Ingrediente]
        self.productos: ProductoRepository
        self.producto_categorias: BaseRepository[ProductoCategoria]
        self.producto_ingredientes: BaseRepository[ProductoIngrediente]
        self.direcciones: DireccionRepository
        self.pedidos: PedidoRepository
        self.detalles_pedido: DetallePedidoRepository
        self.historial_estados_pedido: HistorialEstadoPedidoRepository
        self.pagos: PagoRepository
        self.webhook_events: WebhookEventRepository
        self.metricas: MetricasRepository
        self.configuracion: ConfiguracionRepository

    async def __aenter__(self) -> Self:
        self.session = self._session_factory()
        self.usuarios = BaseRepository(self.session, Usuario)
        self.admin_usuarios = AdminUsuarioRepository(self.session)
        self.roles = BaseRepository(self.session, Rol)
        self.usuarios_roles = BaseRepository(self.session, UsuarioRol)
        self.refresh_tokens = BaseRepository(self.session, RefreshToken)
        self.estados_pedido = BaseRepository(self.session, EstadoPedido)
        self.formas_pago = BaseRepository(self.session, FormaPago)
        self.categorias = BaseRepository(self.session, Categoria)
        self.ingredientes = BaseRepository(self.session, Ingrediente)
        self.productos = ProductoRepository(self.session)
        self.producto_categorias = BaseRepository(self.session, ProductoCategoria)
        self.producto_ingredientes = BaseRepository(self.session, ProductoIngrediente)
        self.direcciones = DireccionRepository(self.session)
        self.pedidos = PedidoRepository(self.session)
        self.detalles_pedido = DetallePedidoRepository(self.session)
        self.historial_estados_pedido = HistorialEstadoPedidoRepository(self.session)
        self.pagos = PagoRepository(self.session)
        self.webhook_events = WebhookEventRepository(self.session)
        self.metricas = MetricasRepository(self.session)
        self.configuracion = ConfiguracionRepository(self.session)
        return self

    async def __aexit__(self, exc_type, exc, tb) -> None:
        assert self.session is not None
        try:
            if exc_type is None:
                await self.session.commit()
            else:
                await self.session.rollback()
        finally:
            await self.session.close()
            self.session = None

    async def commit(self) -> None:
        if self.session is None:
            raise RuntimeError("UnitOfWork session is not active")
        await self.session.commit()

    async def rollback(self) -> None:
        if self.session is None:
            raise RuntimeError("UnitOfWork session is not active")
        await self.session.rollback()

