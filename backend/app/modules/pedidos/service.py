from __future__ import annotations

from collections import defaultdict
from datetime import date
from decimal import Decimal

from sqlalchemy import select

from app.core.uow import UnitOfWork
from app.modules.configuracion.service import obtener_costo_envio
from app.modules.ingredientes.model import Ingrediente
from app.modules.pagos.schemas import serialize_pago
from app.modules.pedidos.fsm import (
    ONLINE_PAYMENT_METHODS,
    TRANSICION_SISTEMA,
    es_terminal,
    es_transicion_valida,
    roles_permitidos,
)
from app.modules.pedidos.model import DetallePedido, HistorialEstadoPedido, Pedido
from app.modules.pedidos.schemas import CrearPedidoRequest, ItemPedidoRequest, ValidarItemRequest, money
from app.modules.productos.model import Producto
from app.modules.usuarios.model import Usuario
from app.shared.auth import AuthenticatedUser
from app.shared.errors import ConflictError, ForbiddenError, InputValidationError, NotFoundError

ESTADO_INICIAL = "PENDIENTE"
ADDRESS_NOT_FOUND = "Address not found."
ORDER_NOT_FOUND = "Order not found."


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
    costo_envio = await obtener_costo_envio(uow)
    total = money(subtotal + costo_envio)

    pedido = await uow.pedidos.create(
        Pedido(
            usuario_id=usuario_id,
            estado_codigo=ESTADO_INICIAL,
            forma_pago_codigo=forma_pago_codigo,
            direccion_id=address.id,
            direccion_snapshot=direccion_snapshot,
            notas=_normalize_optional(data.notas),
            costo_envio=costo_envio,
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

    if forma_pago_codigo == "EFECTIVO":
        await _adjust_order_stock(uow, pedido.id, sign=-1)
        pedido = await uow.pedidos.update(pedido, {"estado_codigo": "CONFIRMADO"})
        await uow.historial_estados_pedido.create(
            HistorialEstadoPedido(
                pedido_id=pedido.id,
                estado_desde=ESTADO_INICIAL,
                estado_nuevo="CONFIRMADO",
                usuario_id=None,
                motivo="Confirmación automática (pago en efectivo)",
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


def _normalize_estado(value: str | None) -> str:
    return (value or "").strip().upper()


MANAGEMENT_ROLES = {"PEDIDOS", "ADMIN"}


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


async def listar_pedidos(
    uow: UnitOfWork,
    *,
    actor: AuthenticatedUser,
    skip: int = 0,
    limit: int = 20,
    estado: str | None = None,
    desde: date | None = None,
    hasta: date | None = None,
    busqueda: str | None = None,
    solo_propios: bool = False,
) -> dict:
    """List orders visible to the caller, newest first, with filters and pagination."""
    if desde is not None and hasta is not None and desde > hasta:
        raise InputValidationError(
            "Invalid date range.",
            errors=[{"field": "hasta", "message": "Start date must be on or before end date."}],
        )

    usuario_id = _resolve_visibility_scope(actor, solo_propios=solo_propios)
    estado_normalizado = _normalize_estado(estado) or None
    result = await uow.pedidos.list_visible(
        usuario_id=usuario_id,
        estado=estado_normalizado,
        desde=desde,
        hasta=hasta,
        busqueda=_normalize_optional(busqueda),
        skip=skip,
        limit=limit,
    )
    return {
        "items": result.items,
        "total": result.total,
        "skip": result.skip,
        "limit": result.limit,
    }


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
                f"Insufficient stock for \"{nombre}\": required {cantidad}, available {disponible}."
            )
        raise ConflictError(
            f"Could not restore stock for \"{nombre}\": quantity {cantidad}, available {disponible}."
        )


async def avanzar_estado(
    uow: UnitOfWork,
    *,
    pedido_id: int,
    nuevo_estado: str,
    actor: AuthenticatedUser | None,
    motivo: str | None = None,
) -> dict:
    """Advance or cancel an order through the explicit FSM.

    ``actor=None`` is the SISTEMA path, restricted to PENDIENTE -> CONFIRMADO
    and recorded with ``usuario_id = NULL``. No commits happen here: the caller
    owns the Unit of Work transaction, so any failure rolls back state, history
    and stock together.
    """
    pedido = await uow.pedidos.get_by_id_for_update(pedido_id)
    if pedido is None:
        raise NotFoundError(ORDER_NOT_FOUND)

    estado_actual = pedido.estado_codigo
    objetivo = _normalize_estado(nuevo_estado)
    motivo_normalizado = _normalize_optional(motivo)

    if actor is None:
        if (estado_actual, objetivo) != TRANSICION_SISTEMA:
            raise ConflictError(
                f"The system can only confirm pending orders; cannot move {estado_actual} to {objetivo}."
            )
    else:
        # P0-06: enforce role and ownership BEFORE inspecting or revealing estado_actual.
        actor_roles = set(actor.roles or [])
        if not actor_roles.intersection({"CLIENT", "PEDIDOS", "ADMIN"}):
            raise ForbiddenError("Insufficient role for this order transition.")
        if not actor_roles.intersection(MANAGEMENT_ROLES) and pedido.usuario_id != actor.id:
            raise ForbiddenError("Clients can only operate on their own orders.")

        if not es_transicion_valida(estado_actual, objetivo):
            if es_terminal(estado_actual):
                raise ConflictError(f"Order in terminal state {estado_actual} cannot change state.")
            raise ConflictError(f"Cannot transition order from {estado_actual} to {objetivo}.")

        if (estado_actual, objetivo) == TRANSICION_SISTEMA:
            if pedido.forma_pago_codigo in ONLINE_PAYMENT_METHODS:
                raise ConflictError(
                    "Orders with online payment can only be confirmed by the payment system."
                )
            allowed_roles = roles_permitidos(
                estado_actual, objetivo, forma_pago_codigo=pedido.forma_pago_codigo
            )
            if not allowed_roles.intersection(actor_roles):
                raise ForbiddenError("Insufficient role for this order transition.")
        else:
            allowed_roles = roles_permitidos(
                estado_actual, objetivo, forma_pago_codigo=pedido.forma_pago_codigo
            )
            if not allowed_roles.intersection(actor_roles):
                raise ForbiddenError("Insufficient role for this order transition.")

        if objetivo == "CANCELADO" and not motivo_normalizado:
            raise InputValidationError(
                "A motive is required to cancel an order.",
                errors=[{"field": "motivo", "message": "Cancellation motive is required."}],
            )

    if estado_actual == "PENDIENTE" and objetivo == "CONFIRMADO":
        await _adjust_order_stock(uow, pedido_id, sign=-1)
    elif objetivo == "CANCELADO" and estado_actual in {"CONFIRMADO", "EN_PREP"}:
        await _adjust_order_stock(uow, pedido_id, sign=+1)

    pedido = await uow.pedidos.update(pedido, {"estado_codigo": objetivo})
    await uow.historial_estados_pedido.create(
        HistorialEstadoPedido(
            pedido_id=pedido_id,
            estado_desde=estado_actual,
            estado_nuevo=objetivo,
            usuario_id=actor.id if actor is not None else None,
            motivo=motivo_normalizado,
        )
    )

    return {
        "id": pedido.id,
        "estado_codigo": pedido.estado_codigo,
        "total": pedido.total,
        "created_at": pedido.created_at,
        "updated_at": pedido.updated_at,
    }


async def _serializar_historial(uow: UnitOfWork, pedido_id: int) -> list[dict]:
    """Build chronological history entries with resolved actor display names."""
    rows = await uow.historial_estados_pedido.list_by_pedido(pedido_id)
    actor_ids = sorted({row.usuario_id for row in rows if row.usuario_id is not None})
    users: dict[int, Usuario] = {}
    if actor_ids:
        result = await uow.session.execute(select(Usuario).where(Usuario.id.in_(actor_ids)))
        users = {user.id: user for user in result.scalars().all()}

    result_items: list[dict] = []
    for row in rows:
        if row.usuario_id is None:
            actor_name = "SISTEMA"
        else:
            user = users.get(row.usuario_id)
            if user is None:
                actor_name = f"Usuario {row.usuario_id}"
            else:
                actor_name = f"{user.nombre} {user.apellido}".strip() or user.email
        result_items.append(
            {
                "id": row.id,
                "pedido_id": row.pedido_id,
                "estado_desde": row.estado_desde,
                "estado_nuevo": row.estado_nuevo,
                "usuario_id": row.usuario_id,
                "actor": actor_name,
                "motivo": row.motivo,
                "created_at": row.created_at,
            }
        )
    return result_items


async def obtener_historial(uow: UnitOfWork, pedido_id: int, actor: AuthenticatedUser) -> list[dict]:
    """Return the append-only transition history ordered chronologically."""
    pedido = await uow.pedidos.get_by_id(pedido_id)
    if pedido is None:
        raise NotFoundError(ORDER_NOT_FOUND)

    actor_roles = set(actor.roles or [])
    if not actor_roles.intersection({"PEDIDOS", "ADMIN"}):
        if "CLIENT" not in actor_roles or pedido.usuario_id != actor.id:
            raise ForbiddenError("You do not have permission to view this order history.")

    return await _serializar_historial(uow, pedido_id)


async def _ingredient_names(uow: UnitOfWork, ingredient_ids: list[int]) -> dict[int, str]:
    """Resolve ingredient names including soft-deleted rows (IDs are snapshotted, names are not)."""
    if not ingredient_ids:
        return {}
    stmt = select(Ingrediente.id, Ingrediente.nombre).where(Ingrediente.id.in_(ingredient_ids))
    rows = (await uow.session.execute(stmt)).all()
    return {int(row[0]): row[1] for row in rows}


async def obtener_pedido(uow: UnitOfWork, pedido_id: int, actor: AuthenticatedUser) -> dict:
    """Return full order detail honoring role/ownership visibility rules."""
    pedido = await uow.pedidos.get_by_id(pedido_id)
    if pedido is None:
        raise NotFoundError(ORDER_NOT_FOUND)

    scope_usuario_id = _resolve_visibility_scope(actor)
    if scope_usuario_id is not None and pedido.usuario_id != scope_usuario_id:
        raise ForbiddenError("You do not have permission to view this order.")

    lines = await uow.detalles_pedido.list_by_pedido(pedido_id)
    ingredient_ids = sorted(
        {
            int(ingrediente_id)
            for line in lines
            for ingrediente_id in (line.personalizacion or [])
        }
    )
    names = await _ingredient_names(uow, ingredient_ids)

    items: list[dict] = []
    subtotal = Decimal("0.00")
    for line in lines:
        personalizacion = list(line.personalizacion) if line.personalizacion else []
        line_subtotal = money(line.precio_snapshot * line.cantidad)
        subtotal += line_subtotal
        items.append(
            {
                "producto_id": line.producto_id,
                "nombre_snapshot": line.nombre_snapshot,
                "precio_snapshot": line.precio_snapshot,
                "cantidad": line.cantidad,
                "personalizacion": personalizacion,
                "exclusiones": [
                    {
                        "ingrediente_id": ingrediente_id,
                        "nombre": names.get(ingrediente_id, f"Ingrediente {ingrediente_id}"),
                    }
                    for ingrediente_id in personalizacion
                ],
                "nota": line.nota,
                "subtotal": line_subtotal,
            }
        )
    subtotal = money(subtotal)

    owner = await uow.usuarios.get_by_id(pedido.usuario_id, incluir_eliminados=True)
    if owner is None:
        cliente = {"id": pedido.usuario_id, "nombre": "", "apellido": "", "email": ""}
    else:
        cliente = {
            "id": owner.id,
            "nombre": owner.nombre,
            "apellido": owner.apellido,
            "email": owner.email,
        }

    historial = await _serializar_historial(uow, pedido_id)
    pago = await uow.pagos.get_latest_by_pedido(pedido_id)
    return {
        "id": pedido.id,
        "estado_codigo": pedido.estado_codigo,
        "forma_pago_codigo": pedido.forma_pago_codigo,
        "notas": pedido.notas,
        "direccion_snapshot": pedido.direccion_snapshot,
        "cliente": cliente,
        "items": items,
        "historial": historial,
        "subtotal": subtotal,
        "costo_envio": pedido.costo_envio,
        "total": pedido.total,
        "pago": serialize_pago(pago) if pago is not None else None,
        "created_at": pedido.created_at,
        "updated_at": pedido.updated_at,
    }


async def validar_pedido(uow: UnitOfWork, items: list[ValidarItemRequest]) -> dict:
    """Read-only pre-checkout evaluation; never writes, flushes or locks."""
    producto_ids = sorted({item.producto_id for item in items})
    result = await uow.session.execute(select(Producto).where(Producto.id.in_(producto_ids)))
    products_by_id = {producto.id: producto for producto in result.scalars().all()}
    removable_map = await uow.productos.removable_ingredient_ids_for(producto_ids)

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

        has_problem = False
        if producto.deleted_at is not None:
            has_problem = True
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
            has_problem = True
            problemas.append(
                {
                    "producto_id": producto_id,
                    "nombre": producto.nombre,
                    "codigo": "no_disponible",
                    "cantidad_solicitada": cantidad_solicitada,
                    "stock_disponible": producto.stock_cantidad,
                }
            )
        else:
            if cantidad_solicitada > producto.stock_cantidad:
                has_problem = True
                problemas.append(
                    {
                        "producto_id": producto_id,
                        "nombre": producto.nombre,
                        "codigo": "stock_insuficiente",
                        "cantidad_solicitada": cantidad_solicitada,
                        "stock_disponible": producto.stock_cantidad,
                    }
                )

            allowed_exclusions = removable_map.get(producto_id, set())
            invalid_exclusion = any(
                ingrediente_id not in allowed_exclusions
                for item in items
                if item.producto_id == producto_id
                for ingrediente_id in _normalize_exclusions(item.exclusiones)
            )
            if invalid_exclusion:
                has_problem = True
                problemas.append(
                    {
                        "producto_id": producto_id,
                        "nombre": producto.nombre,
                        "codigo": "exclusion_invalida",
                        "cantidad_solicitada": cantidad_solicitada,
                        "stock_disponible": producto.stock_cantidad,
                    }
                )

        if not has_problem:
            subtotal += money(precio_actual * cantidad_solicitada)

    subtotal = money(subtotal)
    costo_envio = await obtener_costo_envio(uow)
    total = money(subtotal + costo_envio)
    return {
        "valido": not problemas and not cambios_precio,
        "cambios_precio": cambios_precio,
        "problemas": problemas,
        "subtotal": subtotal,
        "costo_envio": costo_envio,
        "total": total,
    }
