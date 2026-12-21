from __future__ import annotations

import uuid

import pytest

from app.core.uow import UnitOfWork
from app.modules.pedidos.model import DetallePedido, HistorialEstadoPedido, Pedido
from tests.modules.pedidos.conftest import (
    append_transition,
    create_address,
    create_ingredient,
    create_order,
    create_product,
    seed_catalogs,
    seed_pedido_user,
)


def _email(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}@example.com"


@pytest.mark.asyncio
async def test_pedido_factories_create_and_read_fixtures(client):
    await seed_catalogs()
    user_id = await seed_pedido_user(email=_email("fx"))
    address = await create_address(user_id)
    ingredient = await create_ingredient("Cebolla")
    product = await create_product("Milanesa", precio="1250.00", ingredientes=((ingredient.id, True),))

    async with UnitOfWork() as uow:
        stored = await uow.productos.get_by_id(product.id)
        stored_address = await uow.direcciones.get_for_user(address.id, user_id)
        estados = await uow.estados_pedido.list_all()
        formas = await uow.formas_pago.list_all()

    assert stored is not None and stored.nombre == "Milanesa"
    assert stored_address is not None and stored_address.calle == "Av. Siempre Viva"
    assert len(estados) == 6
    assert len(formas) == 3


@pytest.mark.asyncio
async def test_order_helpers_create_lines_and_append_transitions(db_session_factory):
    await seed_catalogs(db_session_factory)
    user_id = await seed_pedido_user(email=_email("helper"), session_factory=db_session_factory)
    product = await create_product("Milanesa", precio="1250.00", stock=10, session_factory=db_session_factory)

    pedido = await create_order(
        user_id,
        items=((product.id, 2),),
        session_factory=db_session_factory,
    )
    await append_transition(
        pedido.id,
        "CONFIRMADO",
        usuario_id=user_id,
        motivo="Pago confirmado",
        session_factory=db_session_factory,
    )

    async with UnitOfWork(db_session_factory) as uow:
        stored = await uow.pedidos.get_by_id(pedido.id)
        lines = await uow.detalles_pedido.list_by_pedido(pedido.id)
        history = await uow.historial_estados_pedido.list_by_pedido(pedido.id)

    assert stored.estado_codigo == "CONFIRMADO"
    assert stored.total == 2550
    assert [(line.producto_id, line.cantidad, line.nombre_snapshot) for line in lines] == [
        (product.id, 2, "Milanesa")
    ]
    assert [(row.estado_desde, row.estado_nuevo, row.usuario_id, row.motivo) for row in history] == [
        (None, "PENDIENTE", user_id, None),
        ("PENDIENTE", "CONFIRMADO", user_id, "Pago confirmado"),
    ]


@pytest.mark.asyncio
async def test_pedido_tables_are_empty_between_tests(client):
    async with UnitOfWork() as uow:
        assert await uow.pedidos.list_all() == []
        assert await uow.detalles_pedido.list_all() == []
        assert await uow.historial_estados_pedido.list_all() == []

    assert Pedido.__tablename__ == "pedidos"
    assert DetallePedido.__tablename__ == "detalles_pedido"
    assert HistorialEstadoPedido.__tablename__ == "historial_estados_pedido"
