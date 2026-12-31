from __future__ import annotations

from app.modules.productos.model import Producto
from app.modules.productos.repository import ProductoRepository
from app.shared.errors import NotFoundError


def _public_summary(producto: Producto) -> dict:
    return {
        "id": producto.id,
        "nombre": producto.nombre,
        "descripcion": producto.descripcion,
        "imagen_url": producto.imagen_url,
        "precio_base": producto.precio_base,
        "disponible": producto.disponible,
        "hay_stock": producto.stock_cantidad > 0,
    }


def _management_summary(producto: Producto) -> dict:
    return {
        "id": producto.id,
        "nombre": producto.nombre,
        "descripcion": producto.descripcion,
        "imagen_url": producto.imagen_url,
        "precio_base": producto.precio_base,
        "disponible": producto.disponible,
        "stock_cantidad": producto.stock_cantidad,
        "hay_stock": producto.stock_cantidad > 0,
        "deleted_at": producto.deleted_at,
    }


async def _public_detail(repo: ProductoRepository, producto: Producto) -> dict:
    data = _public_summary(producto)
    data["categorias"] = await repo.list_product_categories(producto.id)
    data["ingredientes"] = await repo.list_product_ingredients(producto.id)
    return data


async def _management_detail(repo: ProductoRepository, producto: Producto) -> dict:
    data = _management_summary(producto)
    data["categorias"] = await repo.list_product_categories(producto.id)
    data["ingredientes"] = await repo.list_product_ingredients(producto.id)
    return data


async def _get_active_product_or_404(repo: ProductoRepository, producto_id: int) -> Producto:
    producto = await repo.get_by_id_active(producto_id)
    if producto is None:
        raise NotFoundError("Product not found.")
    return producto
