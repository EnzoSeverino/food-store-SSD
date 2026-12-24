from __future__ import annotations

from sqlmodel import SQLModel

NAMING_CONVENTION = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}

# Mutate existing metadata so already-imported models remain registered.
SQLModel.metadata.naming_convention = NAMING_CONVENTION

# Import all models so Alembic autogenerate sees them.
from app.modules.usuarios.model import Rol, Usuario, UsuarioRol  # noqa: E402,F401
from app.modules.refreshtokens.model import RefreshToken  # noqa: E402,F401
from app.modules.pedidos.model import (  # noqa: E402,F401
    DetallePedido,
    EstadoPedido,
    HistorialEstadoPedido,
    Pedido,
)
from app.modules.pagos.model import FormaPago, Pago, WebhookEvent  # noqa: E402,F401
from app.modules.categorias.model import Categoria  # noqa: E402,F401
from app.modules.ingredientes.model import Ingrediente  # noqa: E402,F401
from app.modules.productos.model import Producto, ProductoCategoria, ProductoIngrediente  # noqa: E402,F401
from app.modules.direcciones.model import DireccionEntrega  # noqa: E402,F401
from app.modules.configuracion.model import Configuracion  # noqa: E402,F401
