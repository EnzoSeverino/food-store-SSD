from __future__ import annotations

from collections import defaultdict
from decimal import Decimal

from sqlalchemy import select

from app.core.uow import UnitOfWork
from app.modules.pedidos.model import DetallePedido, HistorialEstadoPedido, Pedido
from app.modules.pedidos.schemas import CrearPedidoRequest, ItemPedidoRequest, ValidarItemRequest, money
from app.modules.productos.model import Producto
from app.shared.errors import ConflictError, InputValidationError, NotFoundError

ESTADO_INICIAL = "PENDIENTE"
COSTO_ENVIO = Decimal("50.00")
ADDRESS_NOT_FOUND = "Address not found."


def _normalize_optional(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


def _normalize_exclusions(exclusiones: list[int]) -> list[int]:
    return sorted({int(ingrediente_id) for ingrediente_id in exclusiones})


def _normalize_forma_pago(value: str) -> str:
    return value.strip().upper()


def _normalize_items(items: list[ItemPedidoRequest]) -> list[dict]:
    normalized: list[dict] = []
    for item in items:
        normalized.append(
            {
                "producto_id": item.producto_id,
                "cantidad": item.cantidad,
                "exclusiones": _normalize_exclusions(item.exclusiones),
                "nota": _normalize_optional(item.nota),
                "precio_unitario": item.precio_unitario,
            }
        )
    return normalized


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


async def crear_pedido(uow: UnitOfWork, *, usuario_id: int, data: CrearPedidoRequest) -> dict:
    items = _normalize_items(data.items)

    address = await uow.direcciones.get_for_user(data.direccion_id, usuario_id)
    if address is None:
        raise NotFoundError(ADDRESS_NOT_FOUND)
    direccion_snapshot = _address_snapshot(address)

    forma_pago_codigo = _normalize_forma_pago(data.forma_pago_codigo)
    forma_pago = await uow.formas_pago.get_by_id(forma_pago_codigo) if forma_pago_codigo else None
    if forma_pago is None or not forma_pago.habilitado:
        raise InputValidationError(
            "Invalid payment method.",
            errors=[{"field": "forma_pago_codigo", "message": "Payment method is not available."}],
        )

    producto_ids = [item["producto_id"] for item in items]
    products = await uow.productos.lock_by_ids(producto_ids)
    products_by_id = {producto.id: producto for producto in products}

    for item in items:
        producto = products_by_id.get(item["producto_id"])
        if producto is None:
            raise ConflictError(f"Product {item['producto_id']} was not found.")
        if producto.deleted_at is not None:
            raise ConflictError(f"Product \"{producto.nombre}\" has been deleted.")
        if not producto.disponible:
            raise ConflictError(f"Product \"{producto.nombre}\" is not available.")

    removable_map = await uow.productos.removable_ingredient_ids_for(producto_ids)
    exclusion_errors: list[dict[str, str]] = []
    for index, item in enumerate(items):
        allowed = removable_map.get(item["producto_id"], set())
        for ingrediente_id in item["exclusiones"]:
            if ingrediente_id not in allowed:
                exclusion_errors.append(
                    {
                        "field": f"items.{index}.exclusiones",
                        "message": f"Ingredient {ingrediente_id} cannot be excluded from this product.",
                    }
                )
    if exclusion_errors:
        raise InputValidationError("Invalid order data.", errors=exclusion_errors)

    requested_quantities: dict[int, int] = defaultdict(int)
    for item in items:
        requested_quantities[item["producto_id"]] += item["cantidad"]
    for producto_id in sorted(requested_quantities):
        producto = products_by_id[producto_id]
        requested = requested_quantities[producto_id]
        if requested > producto.stock_cantidad:
            raise ConflictError(
                f"Insufficient stock for \"{producto.nombre}\": requested {requested}, "
                f"available {producto.stock_cantidad}."
            )

    for item in items:
        producto = products_by_id[item["producto_id"]]
        expected_price = item["precio_unitario"]
        if expected_price is not None and money(expected_price) != money(producto.precio_base):
            raise ConflictError(
                f"The price for \"{producto.nombre}\" has changed: expected {money(expected_price)}, "
                f"current price is {money(producto.precio_base)}."
            )

    created_lines: list[tuple[DetallePedido, Decimal]] = []
    subtotal = Decimal("0.00")
    for item in items:
        producto = products_by_id[item["producto_id"]]
        unit_price = money(producto.precio_base)
        line_subtotal = money(unit_price * item["cantidad"])
        subtotal += line_subtotal
        personalizacion = item["exclusiones"] or None
        created_lines.append(
            (
                DetallePedido(
                    pedido_id=0,
                    producto_id=producto.id,
                    nombre_snapshot=producto.nombre,
                    precio_snapshot=unit_price,
                    cantidad=item["cantidad"],
                    personalizacion=personalizacion,
                    nota=item["nota"],
                ),
                line_subtotal,
            )
        )
    subtotal = money(subtotal)
    total = money(subtotal + COSTO_ENVIO)

    pedido = await uow.pedidos.create(
        Pedido(
            usuario_id=usuario_id,
            estado_codigo=ESTADO_INICIAL,
            forma_pago_codigo=forma_pago_codigo,
            direccion_id=address.id,
            direccion_snapshot=direccion_snapshot,
            notas=_normalize_optional(data.notas),
            costo_envio=COSTO_ENVIO,
            total=total,
        )
    )

    serialized_items: list[dict] = []
    for detalle, line_subtotal in created_lines:
        detalle.pedido_id = pedido.id
        created = await uow.detalles_pedido.create(detalle)
        serialized_items.append(_serialize_item(created, line_subtotal))

    await uow.historial_estados_pedido.create(
        HistorialEstadoPedido(
            pedido_id=pedido.id,
            estado_desde=None,
            estado_nuevo=ESTADO_INICIAL,
            usuario_id=usuario_id,
            motivo=None,
        )
    )

    return {
        "id": pedido.id,
        "estado_codigo": pedido.estado_codigo,
        "forma_pago_codigo": pedido.forma_pago_codigo,
        "subtotal": subtotal,
        "costo_envio": pedido.costo_envio,
        "total": pedido.total,
        "notas": pedido.notas,
        "direccion_snapshot": direccion_snapshot,
        "items": serialized_items,
        "created_at": pedido.created_at,
    }


async def validar_pedido(uow: UnitOfWork, items: list[ValidarItemRequest]) -> dict:
    """Read-only pre-checkout evaluation; never writes, flushes or locks."""
    producto_ids = sorted({item.producto_id for item in items})
    result = await uow.session.execute(select(Producto).where(Producto.id.in_(producto_ids)))
    products_by_id = {producto.id: producto for producto in result.scalars().all()}

    requested_quantities: dict[int, int] = defaultdict(int)
    for item in items:
        requested_quantities[item.producto_id] += item.cantidad

    problemas: list[dict] = []
    cambios_precio: list[dict] = []
    subtotal = Decimal("0.00")

    for producto_id in producto_ids:
        cantidad_solicitada = requested_quantities[producto_id]
        producto = products_by_id.get(producto_id)
        if producto is None:
            problemas.append(
                {
                    "producto_id": producto_id,
                    "nombre": None,
                    "codigo": "no_encontrado",
                    "cantidad_solicitada": cantidad_solicitada,
                    "stock_disponible": None,
                }
            )
            continue

        precio_actual = money(producto.precio_base)
        subtotal += money(precio_actual * cantidad_solicitada)

        for item in items:
            if item.producto_id != producto_id:
                continue
            if money(item.precio_unitario) != precio_actual:
                cambios_precio.append(
                    {
                        "producto_id": producto_id,
                        "nombre": producto.nombre,
                        "precio_carrito": money(item.precio_unitario),
                        "precio_actual": precio_actual,
                    }
                )
                break

        if producto.deleted_at is not None:
            problemas.append(
                {
                    "producto_id": producto_id,
                    "nombre": producto.nombre,
                    "codigo": "eliminado",
                    "cantidad_solicitada": cantidad_solicitada,
                    "stock_disponible": producto.stock_cantidad,
                }
            )
        elif not producto.disponible:
            problemas.append(
                {
                    "producto_id": producto_id,
                    "nombre": producto.nombre,
                    "codigo": "no_disponible",
                    "cantidad_solicitada": cantidad_solicitada,
                    "stock_disponible": producto.stock_cantidad,
                }
            )
        elif cantidad_solicitada > producto.stock_cantidad:
            problemas.append(
                {
                    "producto_id": producto_id,
                    "nombre": producto.nombre,
                    "codigo": "stock_insuficiente",
                    "cantidad_solicitada": cantidad_solicitada,
                    "stock_disponible": producto.stock_cantidad,
                }
            )

    subtotal = money(subtotal)
    total = money(subtotal + COSTO_ENVIO)
    return {
        "valido": not problemas and not cambios_precio,
        "cambios_precio": cambios_precio,
        "problemas": problemas,
        "subtotal": subtotal,
        "costo_envio": COSTO_ENVIO,
        "total": total,
    }
