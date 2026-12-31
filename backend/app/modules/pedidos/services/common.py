from __future__ import annotations

from collections import defaultdict
from decimal import Decimal

from app.core.uow import UnitOfWork
from app.modules.pedidos.model import DetallePedido
from app.shared.auth import AuthenticatedUser
from app.shared.errors import ConflictError, ForbiddenError

ESTADO_INICIAL = "PENDIENTE"
ADDRESS_NOT_FOUND = "Address not found."
ORDER_NOT_FOUND = "Order not found."
MANAGEMENT_ROLES = {"PEDIDOS", "ADMIN"}


def _normalize_optional(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


def _normalize_exclusions(exclusiones: list[int]) -> list[int]:
    return sorted({int(ingrediente_id) for ingrediente_id in exclusiones})


def _normalize_forma_pago(value: str) -> str:
    return value.strip().upper()


def _normalize_estado(value: str | None) -> str:
    return (value or "").strip().upper()


def _address_snapshot(address) -> dict:
    return {
        "direccion_id": address.id,
        "calle": address.calle,
        "numero": address.numero,
        "piso_departamento": address.piso_departamento,
        "ciudad": address.ciudad,
        "codigo_postal": address.codigo_postal,
    }


def _serialize_item(item: DetallePedido, subtotal: Decimal) -> dict:
    return {
        "producto_id": item.producto_id,
        "nombre_snapshot": item.nombre_snapshot,
        "precio_snapshot": item.precio_snapshot,
        "cantidad": item.cantidad,
        "personalizacion": list(item.personalizacion) if item.personalizacion else [],
        "nota": item.nota,
        "subtotal": subtotal,
    }


def _resolve_visibility_scope(
    actor: AuthenticatedUser,
    *,
    solo_propios: bool = False,
) -> int | None:
    """Return the owner id to scope to, or None when the actor can see every order."""
    roles = set(actor.roles or [])
    if roles.intersection(MANAGEMENT_ROLES):
        return actor.id if solo_propios else None
    if "CLIENT" in roles:
        return actor.id
    raise ForbiddenError("You do not have permission to view orders.")


async def _adjust_order_stock(uow: UnitOfWork, pedido_id: int, *, sign: int) -> None:
    """Apply the aggregated ordered quantity to stock; rolls back via the UoW on failure."""
    lines = await uow.detalles_pedido.list_by_pedido(pedido_id)
    quantities: dict[int, int] = defaultdict(int)
    for line in lines:
        quantities[line.producto_id] += line.cantidad

    for producto_id in sorted(quantities):
        cantidad = quantities[producto_id]
        updated = await uow.productos.adjust_stock_for_order(producto_id, sign * cantidad)
        if updated is not None:
            continue
        producto = await uow.productos.get_by_id(producto_id, incluir_eliminados=True)
        nombre = producto.nombre if producto is not None else f"Product {producto_id}"
        disponible = producto.stock_cantidad if producto is not None else 0
        if sign < 0:
            raise ConflictError(
                f'Insufficient stock for "{nombre}": required {cantidad}, available {disponible}.'
            )
        raise ConflictError(
            f'Could not restore stock for "{nombre}": quantity {cantidad}, available {disponible}.'
        )
