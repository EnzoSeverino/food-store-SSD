from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal

import pytest

from app.core.uow import UnitOfWork
from app.modules.pedidos.model import DetallePedido, HistorialEstadoPedido, Pedido
from tests.modules.pedidos.conftest import (
    create_product,
    seed_catalogs,
    seed_pedido_user,
)


def _email(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}@example.com"


async def _create_pedido(session_factory, user_id: int, *, estado: str = "PENDIENTE") -> Pedido:
    async with UnitOfWork(session_factory) as uow:
        return await uow.pedidos.create(
            Pedido(
                usuario_id=user_id,
                estado_codigo=estado,
                forma_pago_codigo="EFECTIVO",
                direccion_snapshot={"direccion_id": None},
                costo_envio=Decimal("50.00"),
                total=Decimal("100.00"),
            )
        )


@pytest.mark.asyncio
async def test_get_by_id_for_update_returns_row_or_none(db_session_factory):
    await seed_catalogs(db_session_factory)
    user_id = await seed_pedido_user(email=_email("lock"), session_factory=db_session_factory)
    pedido = await _create_pedido(db_session_factory, user_id)

    async with UnitOfWork(db_session_factory) as uow:
        locked = await uow.pedidos.get_by_id_for_update(pedido.id)
        missing = await uow.pedidos.get_by_id_for_update(999_999)

    assert locked is not None
    assert locked.id == pedido.id
    assert locked.estado_codigo == "PENDIENTE"
    assert missing is None


@pytest.mark.asyncio
async def test_list_by_pedido_scopes_and_orders_lines(db_session_factory):
    await seed_catalogs(db_session_factory)
    user_id = await seed_pedido_user(email=_email("lines"), session_factory=db_session_factory)
    pedido = await _create_pedido(db_session_factory, user_id)
    other = await _create_pedido(db_session_factory, user_id)
    producto = await create_product("Milanesa", session_factory=db_session_factory)

    async with UnitOfWork(db_session_factory) as uow:
        first = await uow.detalles_pedido.create(
            DetallePedido(
                pedido_id=pedido.id,
                producto_id=producto.id,
                nombre_snapshot="Milanesa",
                precio_snapshot=Decimal("100.00"),
                cantidad=1,
            )
        )
        second = await uow.detalles_pedido.create(
            DetallePedido(
                pedido_id=pedido.id,
                producto_id=producto.id,
                nombre_snapshot="Milanesa",
                precio_snapshot=Decimal("100.00"),
                cantidad=2,
            )
        )
        await uow.detalles_pedido.create(
            DetallePedido(
                pedido_id=other.id,
                producto_id=producto.id,
                nombre_snapshot="Milanesa",
                precio_snapshot=Decimal("100.00"),
                cantidad=5,
            )
        )

    async with UnitOfWork(db_session_factory) as uow:
        lines = await uow.detalles_pedido.list_by_pedido(pedido.id)
        empty = await uow.detalles_pedido.list_by_pedido(999_999)

    assert [line.id for line in lines] == [first.id, second.id]
    assert [line.cantidad for line in lines] == [1, 2]
    assert empty == []


@pytest.mark.asyncio
async def test_list_by_pedido_history_is_chronological_with_id_tiebreaker(db_session_factory):
    await seed_catalogs(db_session_factory)
    user_id = await seed_pedido_user(email=_email("history"), session_factory=db_session_factory)
    pedido = await _create_pedido(db_session_factory, user_id)
    other = await _create_pedido(db_session_factory, user_id)
    base = datetime(2026, 1, 1, 12, 0, tzinfo=timezone.utc)

    async with UnitOfWork(db_session_factory) as uow:
        # Inserted out of chronological order to exercise ORDER BY.
        late = await uow.historial_estados_pedido.create(
            HistorialEstadoPedido(
                pedido_id=pedido.id,
                estado_desde="CONFIRMADO",
                estado_nuevo="EN_CAMINO",
                usuario_id=user_id,
                created_at=base + timedelta(minutes=2),
            )
        )
        first_same_instant = await uow.historial_estados_pedido.create(
            HistorialEstadoPedido(
                pedido_id=pedido.id,
                estado_desde=None,
                estado_nuevo="PENDIENTE",
                usuario_id=user_id,
                created_at=base,
            )
        )
        second_same_instant = await uow.historial_estados_pedido.create(
            HistorialEstadoPedido(
                pedido_id=pedido.id,
                estado_desde="PENDIENTE",
                estado_nuevo="CONFIRMADO",
                usuario_id=None,
                created_at=base,
            )
        )
        await uow.historial_estados_pedido.create(
            HistorialEstadoPedido(
                pedido_id=other.id,
                estado_desde=None,
                estado_nuevo="PENDIENTE",
                usuario_id=user_id,
                created_at=base,
            )
        )

    async with UnitOfWork(db_session_factory) as uow:
        rows = await uow.historial_estados_pedido.list_by_pedido(pedido.id)
        empty = await uow.historial_estados_pedido.list_by_pedido(999_999)

    assert [row.id for row in rows] == [first_same_instant.id, second_same_instant.id, late.id]
    assert [row.estado_nuevo for row in rows] == ["PENDIENTE", "CONFIRMADO", "EN_CAMINO"]
    assert empty == []


@pytest.mark.asyncio
async def test_adjust_stock_for_order_applies_signed_delta_and_blocks_negative(db_session_factory):
    await seed_catalogs(db_session_factory)
    producto = await create_product("Milanesa", stock=10, session_factory=db_session_factory)

    async with UnitOfWork(db_session_factory) as uow:
        decreased = await uow.productos.adjust_stock_for_order(producto.id, -4)
        assert decreased is not None
        assert decreased.stock_cantidad == 6

        rejected = await uow.productos.adjust_stock_for_order(producto.id, -7)
        assert rejected is None
        stored = await uow.productos.get_by_id(producto.id)
        assert stored.stock_cantidad == 6

        restored = await uow.productos.adjust_stock_for_order(producto.id, 2)
        assert restored is not None
        assert restored.stock_cantidad == 8

        missing = await uow.productos.adjust_stock_for_order(999_999, -1)
        assert missing is None


@pytest.mark.asyncio
async def test_adjust_stock_for_order_allows_soft_deleted_products(db_session_factory):
    await seed_catalogs(db_session_factory)
    producto = await create_product("Eliminado", stock=5, deleted=True, session_factory=db_session_factory)

    async with UnitOfWork(db_session_factory) as uow:
        decreased = await uow.productos.adjust_stock_for_order(producto.id, -2)
        assert decreased is not None
        assert decreased.stock_cantidad == 3

        rejected = await uow.productos.adjust_stock_for_order(producto.id, -4)
        assert rejected is None

        restored = await uow.productos.adjust_stock_for_order(producto.id, 1)
        assert restored is not None
        assert restored.stock_cantidad == 4

    async with UnitOfWork(db_session_factory) as uow:
        stored = await uow.productos.get_by_id(producto.id, incluir_eliminados=True)
        assert stored.deleted_at is not None
        assert stored.stock_cantidad == 4
