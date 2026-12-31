from __future__ import annotations

from typing import Self

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_async_session_factory
from app.modules.admin.repository import AdminUsuarioRepository
from app.modules.categorias.repository import CategoriaRepository
from app.modules.configuracion.repository import ConfiguracionRepository
from app.modules.direcciones.repository import DireccionRepository
from app.modules.ingredientes.repository import IngredienteRepository
from app.modules.metricas.repository import MetricasRepository
from app.modules.pagos.model import FormaPago
from app.modules.pagos.repository import PagoRepository, WebhookEventRepository
from app.modules.pedidos.model import EstadoPedido
from app.modules.pedidos.repository import (
    DetallePedidoRepository,
    HistorialEstadoPedidoRepository,
    PedidoRepository,
)
from app.modules.productos.model import ProductoCategoria, ProductoIngrediente
from app.modules.productos.repository import ProductoRepository
from app.modules.refreshtokens.repository import RefreshTokenRepository
from app.modules.usuarios.model import Rol, UsuarioRol
from app.modules.usuarios.repository import UsuarioRepository
from app.shared.repositories.base import BaseRepository


class UnitOfWork:
    def __init__(self, session_factory=None, *, readonly: bool = False):
        self._session_factory = session_factory or get_async_session_factory()
        self._readonly = readonly
        self.session: AsyncSession | None = None
        self.usuarios: UsuarioRepository
        self.admin_usuarios: AdminUsuarioRepository
        self.roles: BaseRepository[Rol]
        self.usuarios_roles: BaseRepository[UsuarioRol]
        self.refresh_tokens: RefreshTokenRepository
        self.estados_pedido: BaseRepository[EstadoPedido]
        self.formas_pago: BaseRepository[FormaPago]
        self.categorias: CategoriaRepository
        self.ingredientes: IngredienteRepository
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
        self.usuarios = UsuarioRepository(self.session)
        self.admin_usuarios = AdminUsuarioRepository(self.session)
        self.roles = BaseRepository(self.session, Rol)
        self.usuarios_roles = BaseRepository(self.session, UsuarioRol)
        self.refresh_tokens = RefreshTokenRepository(self.session)
        self.estados_pedido = BaseRepository(self.session, EstadoPedido)
        self.formas_pago = BaseRepository(self.session, FormaPago)
        self.categorias = CategoriaRepository(self.session)
        self.ingredientes = IngredienteRepository(self.session)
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
            if exc_type is None and not self._readonly:
                await self.session.commit()
            else:
                if exc_type is None and self._readonly:
                    # Detach read-only objects before rollback so attributes loaded
                    # during the query remain readable after the session closes.
                    self.session.expunge_all()
                await self.session.rollback()
        finally:
            await self.session.close()
            self.session = None

    async def commit(self) -> None:
        if self.session is None:
            raise RuntimeError("UnitOfWork session is not active")
        if self._readonly:
            raise RuntimeError("Cannot commit a read-only UnitOfWork")
        await self.session.commit()

    async def rollback(self) -> None:
        if self.session is None:
            raise RuntimeError("UnitOfWork session is not active")
        await self.session.rollback()

