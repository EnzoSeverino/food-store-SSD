from __future__ import annotations

from collections import defaultdict
from decimal import Decimal

from app.core.uow import UnitOfWork
from app.modules.configuracion.service import obtener_costo_envio
from app.modules.pedidos.schemas import ValidarItemRequest
from app.modules.pedidos.services.common import _normalize_exclusions
from app.shared.money import money


async def validar_pedido(uow: UnitOfWork, items: list[ValidarItemRequest]) -> dict:
    """Read-only pre-checkout evaluation; never writes, flushes or locks."""
    producto_ids = sorted({item.producto_id for item in items})
    products_by_id = await uow.productos.get_by_ids(producto_ids)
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
