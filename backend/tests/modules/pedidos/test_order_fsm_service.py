from __future__ import annotations

import uuid

import pytest

from app.core.uow import UnitOfWork
from app.modules.pedidos.service import avanzar_estado, obtener_historial
from app.modules.productos.repository import ProductoRepository
from app.modules.usuarios.model import Usuario
from app.shared.auth import AuthenticatedUser
from app.shared.errors import ConflictError, ForbiddenError, InputValidationError, NotFoundError
from tests.modules.pedidos.conftest import (
    append_transition,
    create_order,
    create_product,
    seed_catalogs,
    seed_pedido_user,
)
from tests.support import TEST_PASSWORD_HASH


def _email(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}@example.com"


async def _make_actor(session_factory, *, roles: tuple[str, ...] = ("PEDIDOS",)) -> tuple[AuthenticatedUser, int]:
    email = _email("actor")
    user_id = await seed_pedido_user(email=email, roles=roles, session_factory=session_factory)
    async with UnitOfWork(session_factory) as uow:
        user = await uow.usuarios.get_by_id(user_id)
    return AuthenticatedUser(user=user, roles=list(roles)), user_id


async def _snapshot(session_factory, pedido_id: int, producto_ids: tuple[int, ...] = ()):
    async with UnitOfWork(session_factory) as uow:
        pedido = await uow.pedidos.get_by_id(pedido_id)
        history = await uow.historial_estados_pedido.list_by_pedido(pedido_id)
        stocks = {}
        for producto_id in producto_ids:
            producto = await uow.productos.get_by_id(producto_id, incluir_eliminados=True)
            stocks[producto_id] = producto.stock_cantidad
    return pedido.estado_codigo, len(history), stocks


async def _expect_error(session_factory, error_cls, **kwargs):
    with pytest.raises(error_cls) as exc_info:
        async with UnitOfWork(session_factory) as uow:
            await avanzar_estado(uow, **kwargs)
    return exc_info.value


async def _advance(session_factory, **kwargs):
    async with UnitOfWork(session_factory) as uow:
        return await avanzar_estado(uow, **kwargs)


@pytest.mark.asyncio
async def test_avanzar_estado_advances_through_full_path_and_decrements_stock(db_session_factory):
    await seed_catalogs(db_session_factory)
    client_id = await seed_pedido_user(email=_email("client"), session_factory=db_session_factory)
    manager, manager_id = await _make_actor(db_session_factory, roles=("PEDIDOS",))
    product = await create_product("Milanesa", precio="100.00", stock=10, session_factory=db_session_factory)
    pedido = await create_order(
        client_id,
        items=((product.id, 2),),
        session_factory=db_session_factory,
    )

    confirmed = await _advance(
        db_session_factory,
        pedido_id=pedido.id,
        nuevo_estado="CONFIRMADO",
        actor=None,
    )

    assert confirmed["id"] == pedido.id
    assert confirmed["estado_codigo"] == "CONFIRMADO"
    assert confirmed["total"] == 250

    for objetivo in ("EN_PREP", "EN_CAMINO", "ENTREGADO"):
        result = await _advance(
            db_session_factory,
            pedido_id=pedido.id,
            nuevo_estado=objetivo,
            actor=manager,
        )
        assert result["estado_codigo"] == objetivo

    async with UnitOfWork(db_session_factory) as uow:
        stored = await uow.pedidos.get_by_id(pedido.id)
        stored_product = await uow.productos.get_by_id(product.id)
        history = await uow.historial_estados_pedido.list_by_pedido(pedido.id)

    assert stored.estado_codigo == "ENTREGADO"
    assert stored_product.stock_cantidad == 8
    assert [(row.estado_desde, row.estado_nuevo, row.usuario_id) for row in history] == [
        (None, "PENDIENTE", client_id),
        ("PENDIENTE", "CONFIRMADO", None),
        ("CONFIRMADO", "EN_PREP", manager_id),
        ("EN_PREP", "EN_CAMINO", manager_id),
        ("EN_CAMINO", "ENTREGADO", manager_id),
    ]


@pytest.mark.asyncio
async def test_advance_normalizes_target_state_and_ignores_blank_motive(db_session_factory):
    await seed_catalogs(db_session_factory)
    client_id = await seed_pedido_user(email=_email("client"), session_factory=db_session_factory)
    manager, manager_id = await _make_actor(db_session_factory, roles=("PEDIDOS",))
    product = await create_product("Milanesa", stock=10, session_factory=db_session_factory)
    pedido = await create_order(
        client_id,
        items=((product.id, 1),),
        forma_pago_codigo="EFECTIVO",
        estado="CONFIRMADO",
        session_factory=db_session_factory,
    )

    result = await _advance(
        db_session_factory,
        pedido_id=pedido.id,
        nuevo_estado=" en_prep ",
        actor=manager,
        motivo="   ",
    )

    assert result["estado_codigo"] == "EN_PREP"
    async with UnitOfWork(db_session_factory) as uow:
        history = await uow.historial_estados_pedido.list_by_pedido(pedido.id)
    latest = history[-1]
    assert latest.estado_desde == "CONFIRMADO"
    assert latest.estado_nuevo == "EN_PREP"
    assert latest.usuario_id == manager_id
    assert latest.motivo is None


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("estado_inicial", "objetivo"),
    [
        ("PENDIENTE", "EN_PREP"),
        ("PENDIENTE", "EN_CAMINO"),
        ("CONFIRMADO", "PENDIENTE"),
        ("EN_PREP", "CONFIRMADO"),
        ("EN_CAMINO", "CANCELADO"),
        ("EN_CAMINO", "EN_PREP"),
    ],
)
async def test_invalid_skipped_backward_or_cancel_en_camino_transitions_rejected_without_side_effects(
    db_session_factory, estado_inicial, objetivo
):
    await seed_catalogs(db_session_factory)
    client_id = await seed_pedido_user(email=_email("client"), session_factory=db_session_factory)
    admin, _ = await _make_actor(db_session_factory, roles=("ADMIN",))
    product = await create_product("Milanesa", stock=10, session_factory=db_session_factory)
    pedido = await create_order(
        client_id,
        items=((product.id, 2),),
        estado=estado_inicial,
        session_factory=db_session_factory,
    )
    before = await _snapshot(db_session_factory, pedido.id, (product.id,))

    error = await _expect_error(
        db_session_factory,
        ConflictError,
        pedido_id=pedido.id,
        nuevo_estado=objetivo,
        actor=admin,
        motivo="Porque sí",
    )

    assert error.status == 409
    assert await _snapshot(db_session_factory, pedido.id, (product.id,)) == before


@pytest.mark.asyncio
@pytest.mark.parametrize("estado_terminal", ["ENTREGADO", "CANCELADO"])
async def test_terminal_state_rejects_any_transition(db_session_factory, estado_terminal):
    await seed_catalogs(db_session_factory)
    client_id = await seed_pedido_user(email=_email("client"), session_factory=db_session_factory)
    admin, _ = await _make_actor(db_session_factory, roles=("ADMIN",))
    product = await create_product("Milanesa", stock=10, session_factory=db_session_factory)
    pedido = await create_order(
        client_id,
        items=((product.id, 2),),
        estado=estado_terminal,
        session_factory=db_session_factory,
    )
    before = await _snapshot(db_session_factory, pedido.id, (product.id,))

    for objetivo in ("PENDIENTE", "CONFIRMADO", "EN_PREP", "EN_CAMINO", "ENTREGADO", "CANCELADO"):
        error = await _expect_error(
            db_session_factory,
            ConflictError,
            pedido_id=pedido.id,
            nuevo_estado=objetivo,
            actor=admin,
            motivo="Motivo",
        )
        assert error.status == 409

    assert await _snapshot(db_session_factory, pedido.id, (product.id,)) == before


@pytest.mark.asyncio
@pytest.mark.parametrize("roles", [("PEDIDOS",), ("ADMIN",), ("CLIENT",)])
async def test_manual_confirmation_is_rejected_for_all_human_roles_on_mercadopago(db_session_factory, roles):
    await seed_catalogs(db_session_factory)
    actor, actor_id = await _make_actor(db_session_factory, roles=roles)
    product = await create_product("Milanesa", stock=10, session_factory=db_session_factory)
    pedido = await create_order(
        actor_id,
        items=((product.id, 2),),
        forma_pago_codigo="MERCADOPAGO",
        session_factory=db_session_factory,
    )
    before = await _snapshot(db_session_factory, pedido.id, (product.id,))

    error = await _expect_error(
        db_session_factory,
        ConflictError,
        pedido_id=pedido.id,
        nuevo_estado="CONFIRMADO",
        actor=actor,
    )

    assert error.status == 409
    assert await _snapshot(db_session_factory, pedido.id, (product.id,)) == before


@pytest.mark.asyncio
async def test_pedidos_cannot_cancel_in_preparation_but_admin_can(db_session_factory):
    await seed_catalogs(db_session_factory)
    client_id = await seed_pedido_user(email=_email("client"), session_factory=db_session_factory)
    manager, _ = await _make_actor(db_session_factory, roles=("PEDIDOS",))
    admin, admin_id = await _make_actor(db_session_factory, roles=("ADMIN",))
    product = await create_product("Milanesa", stock=10, session_factory=db_session_factory)
    pedido = await create_order(
        client_id,
        items=((product.id, 2),),
        session_factory=db_session_factory,
    )
    await _advance(db_session_factory, pedido_id=pedido.id, nuevo_estado="CONFIRMADO", actor=None)
    await _advance(db_session_factory, pedido_id=pedido.id, nuevo_estado="EN_PREP", actor=manager)
    before = await _snapshot(db_session_factory, pedido.id, (product.id,))
    assert before[2][product.id] == 8

    error = await _expect_error(
        db_session_factory,
        ForbiddenError,
        pedido_id=pedido.id,
        nuevo_estado="CANCELADO",
        actor=manager,
        motivo="Sin cliente",
    )
    assert error.status == 403
    assert await _snapshot(db_session_factory, pedido.id, (product.id,)) == before

    result = await _advance(
        db_session_factory,
        pedido_id=pedido.id,
        nuevo_estado="CANCELADO",
        actor=admin,
        motivo="  Sin cliente  ",
    )
    assert result["estado_codigo"] == "CANCELADO"

    async with UnitOfWork(db_session_factory) as uow:
        stored_product = await uow.productos.get_by_id(product.id)
        history = await uow.historial_estados_pedido.list_by_pedido(pedido.id)
    assert stored_product.stock_cantidad == 10
    assert history[-1].estado_desde == "EN_PREP"
    assert history[-1].estado_nuevo == "CANCELADO"
    assert history[-1].usuario_id == admin_id
    assert history[-1].motivo == "Sin cliente"


@pytest.mark.asyncio
async def test_role_without_permission_for_transition_is_forbidden(db_session_factory):
    await seed_catalogs(db_session_factory)
    client_id = await seed_pedido_user(email=_email("client"), session_factory=db_session_factory)
    stock_user, _ = await _make_actor(db_session_factory, roles=("STOCK",))
    client_actor, _ = await _make_actor(db_session_factory, roles=("CLIENT",))
    product = await create_product("Milanesa", stock=10, session_factory=db_session_factory)
    pedido = await create_order(
        client_id,
        items=((product.id, 1),),
        estado="CONFIRMADO",
        session_factory=db_session_factory,
    )
    before = await _snapshot(db_session_factory, pedido.id, (product.id,))

    for actor in (stock_user, client_actor):
        error = await _expect_error(
            db_session_factory,
            ForbiddenError,
            pedido_id=pedido.id,
            nuevo_estado="EN_PREP",
            actor=actor,
        )
        assert error.status == 403

    assert await _snapshot(db_session_factory, pedido.id, (product.id,)) == before


@pytest.mark.asyncio
async def test_client_ownership_and_pending_cancellation(db_session_factory):
    await seed_catalogs(db_session_factory)
    owner, owner_id = await _make_actor(db_session_factory, roles=("CLIENT",))
    other, other_id = await _make_actor(db_session_factory, roles=("CLIENT",))
    product = await create_product("Milanesa", stock=10, session_factory=db_session_factory)

    pedido = await create_order(
        owner_id,
        items=((product.id, 2),),
        session_factory=db_session_factory,
    )
    before = await _snapshot(db_session_factory, pedido.id, (product.id,))

    error = await _expect_error(
        db_session_factory,
        ForbiddenError,
        pedido_id=pedido.id,
        nuevo_estado="CANCELADO",
        actor=other,
        motivo="No es mío",
    )
    assert error.status == 403
    assert await _snapshot(db_session_factory, pedido.id, (product.id,)) == before

    missing_motive = await _expect_error(
        db_session_factory,
        InputValidationError,
        pedido_id=pedido.id,
        nuevo_estado="CANCELADO",
        actor=owner,
    )
    assert missing_motive.status == 400
    assert missing_motive.errors == [
        {"field": "motivo", "message": "Cancellation motive is required."}
    ]
    assert await _snapshot(db_session_factory, pedido.id, (product.id,)) == before

    blank_motive = await _expect_error(
        db_session_factory,
        InputValidationError,
        pedido_id=pedido.id,
        nuevo_estado="CANCELADO",
        actor=owner,
        motivo="   ",
    )
    assert blank_motive.status == 400
    assert await _snapshot(db_session_factory, pedido.id, (product.id,)) == before

    result = await _advance(
        db_session_factory,
        pedido_id=pedido.id,
        nuevo_estado="CANCELADO",
        actor=owner,
        motivo="  Cliente desistió  ",
    )
    assert result["estado_codigo"] == "CANCELADO"

    async with UnitOfWork(db_session_factory) as uow:
        stored_product = await uow.productos.get_by_id(product.id)
        history = await uow.historial_estados_pedido.list_by_pedido(pedido.id)
        stored_order = await uow.pedidos.get_by_id(pedido.id)
    assert stored_order.estado_codigo == "CANCELADO"
    assert stored_product.stock_cantidad == 10
    assert history[-1].estado_desde == "PENDIENTE"
    assert history[-1].estado_nuevo == "CANCELADO"
    assert history[-1].usuario_id == owner_id
    assert history[-1].motivo == "Cliente desistió"


@pytest.mark.asyncio
async def test_client_cannot_advance_own_order(db_session_factory):
    await seed_catalogs(db_session_factory)
    owner, owner_id = await _make_actor(db_session_factory, roles=("CLIENT",))
    product = await create_product("Milanesa", stock=10, session_factory=db_session_factory)
    pedido = await create_order(
        owner_id,
        items=((product.id, 1),),
        estado="CONFIRMADO",
        session_factory=db_session_factory,
    )
    before = await _snapshot(db_session_factory, pedido.id, (product.id,))

    error = await _expect_error(
        db_session_factory,
        ForbiddenError,
        pedido_id=pedido.id,
        nuevo_estado="EN_PREP",
        actor=owner,
    )

    assert error.status == 403
    assert await _snapshot(db_session_factory, pedido.id, (product.id,)) == before


@pytest.mark.asyncio
async def test_duplicate_lines_aggregate_stock_decrement(db_session_factory):
    await seed_catalogs(db_session_factory)
    client_id = await seed_pedido_user(email=_email("client"), session_factory=db_session_factory)
    manager, _ = await _make_actor(db_session_factory, roles=("PEDIDOS",))
    product = await create_product("Empanada", precio="10.00", stock=10, session_factory=db_session_factory)
    pedido = await create_order(
        client_id,
        items=((product.id, 2), (product.id, 3)),
        session_factory=db_session_factory,
    )

    async with UnitOfWork(db_session_factory) as uow:
        result = await avanzar_estado(uow, pedido_id=pedido.id, nuevo_estado="CONFIRMADO", actor=None)
    assert result["estado_codigo"] == "CONFIRMADO"

    async with UnitOfWork(db_session_factory) as uow:
        stored_product = await uow.productos.get_by_id(product.id)
        history = await uow.historial_estados_pedido.list_by_pedido(pedido.id)
    assert stored_product.stock_cantidad == 5
    assert history[-1].estado_nuevo == "CONFIRMADO"

    cancelled = await _advance(
        db_session_factory,
        pedido_id=pedido.id,
        nuevo_estado="CANCELADO",
        actor=manager,
        motivo="Cliente canceló",
    )
    assert cancelled["estado_codigo"] == "CANCELADO"
    async with UnitOfWork(db_session_factory) as uow:
        restored = await uow.productos.get_by_id(product.id)
    assert restored.stock_cantidad == 10


@pytest.mark.asyncio
async def test_insufficient_stock_rolls_back_confirmation_everything(db_session_factory):
    await seed_catalogs(db_session_factory)
    client_id = await seed_pedido_user(email=_email("client"), session_factory=db_session_factory)
    product_a = await create_product("A", stock=10, session_factory=db_session_factory)
    product_b = await create_product("B", stock=1, session_factory=db_session_factory)
    pedido = await create_order(
        client_id,
        items=((product_a.id, 2), (product_b.id, 5)),
        session_factory=db_session_factory,
    )
    before = await _snapshot(db_session_factory, pedido.id, (product_a.id, product_b.id))

    error = await _expect_error(
        db_session_factory,
        ConflictError,
        pedido_id=pedido.id,
        nuevo_estado="CONFIRMADO",
        actor=None,
    )

    assert error.status == 409
    assert "B" in error.detail
    assert "required 5" in error.detail
    assert "available 1" in error.detail
    assert await _snapshot(db_session_factory, pedido.id, (product_a.id, product_b.id)) == before


@pytest.mark.asyncio
async def test_restore_on_cancel_from_confirmed_with_correct_stock_and_history(db_session_factory):
    await seed_catalogs(db_session_factory)
    client_id = await seed_pedido_user(email=_email("client"), session_factory=db_session_factory)
    manager, manager_id = await _make_actor(db_session_factory, roles=("PEDIDOS",))
    product = await create_product("Milanesa", stock=10, session_factory=db_session_factory)
    pedido = await create_order(
        client_id,
        items=((product.id, 3),),
        session_factory=db_session_factory,
    )
    await _advance(db_session_factory, pedido_id=pedido.id, nuevo_estado="CONFIRMADO", actor=None)
    async with UnitOfWork(db_session_factory) as uow:
        assert (await uow.productos.get_by_id(product.id)).stock_cantidad == 7

    result = await _advance(
        db_session_factory,
        pedido_id=pedido.id,
        nuevo_estado="CANCELADO",
        actor=manager,
        motivo="Pago rechazado",
    )

    assert result["estado_codigo"] == "CANCELADO"
    async with UnitOfWork(db_session_factory) as uow:
        stored_product = await uow.productos.get_by_id(product.id)
        history = await uow.historial_estados_pedido.list_by_pedido(pedido.id)
    assert stored_product.stock_cantidad == 10
    assert history[-1].estado_desde == "CONFIRMADO"
    assert history[-1].estado_nuevo == "CANCELADO"
    assert history[-1].usuario_id == manager_id
    assert history[-1].motivo == "Pago rechazado"


@pytest.mark.asyncio
async def test_restore_failure_rolls_back_cancellation(db_session_factory, monkeypatch):
    await seed_catalogs(db_session_factory)
    client_id = await seed_pedido_user(email=_email("client"), session_factory=db_session_factory)
    manager, _ = await _make_actor(db_session_factory, roles=("PEDIDOS",))
    product_a = await create_product("A", stock=10, session_factory=db_session_factory)
    product_b = await create_product("B", stock=10, session_factory=db_session_factory)
    pedido = await create_order(
        client_id,
        items=((product_a.id, 2), (product_b.id, 3)),
        session_factory=db_session_factory,
    )
    await _advance(db_session_factory, pedido_id=pedido.id, nuevo_estado="CONFIRMADO", actor=None)
    before = await _snapshot(db_session_factory, pedido.id, (product_a.id, product_b.id))
    assert before[2] == {product_a.id: 8, product_b.id: 7}

    original = ProductoRepository.adjust_stock_for_order

    async def failing_restore(self, producto_id, delta):
        if producto_id == product_b.id:
            return None
        return await original(self, producto_id, delta)

    monkeypatch.setattr(ProductoRepository, "adjust_stock_for_order", failing_restore)

    error = await _expect_error(
        db_session_factory,
        ConflictError,
        pedido_id=pedido.id,
        nuevo_estado="CANCELADO",
        actor=manager,
        motivo="Falla simulada",
    )

    assert error.status == 409
    assert await _snapshot(db_session_factory, pedido.id, (product_a.id, product_b.id)) == before


@pytest.mark.asyncio
async def test_restore_on_cancel_from_en_prep_by_admin(db_session_factory):
    await seed_catalogs(db_session_factory)
    client_id = await seed_pedido_user(email=_email("client"), session_factory=db_session_factory)
    manager, _ = await _make_actor(db_session_factory, roles=("PEDIDOS",))
    admin, admin_id = await _make_actor(db_session_factory, roles=("ADMIN",))
    product = await create_product("Milanesa", stock=10, session_factory=db_session_factory)
    pedido = await create_order(
        client_id,
        items=((product.id, 4),),
        session_factory=db_session_factory,
    )
    await _advance(db_session_factory, pedido_id=pedido.id, nuevo_estado="CONFIRMADO", actor=None)
    await _advance(db_session_factory, pedido_id=pedido.id, nuevo_estado="EN_PREP", actor=manager)
    async with UnitOfWork(db_session_factory) as uow:
        assert (await uow.productos.get_by_id(product.id)).stock_cantidad == 6

    result = await _advance(
        db_session_factory,
        pedido_id=pedido.id,
        nuevo_estado="CANCELADO",
        actor=admin,
        motivo="Problema en cocina",
    )

    assert result["estado_codigo"] == "CANCELADO"
    async with UnitOfWork(db_session_factory) as uow:
        stored_product = await uow.productos.get_by_id(product.id)
        history = await uow.historial_estados_pedido.list_by_pedido(pedido.id)
    assert stored_product.stock_cantidad == 10
    assert history[-1].usuario_id == admin_id
    assert history[-1].motivo == "Problema en cocina"


@pytest.mark.asyncio
async def test_soft_deleted_product_stock_is_adjusted_on_confirm_and_cancel(db_session_factory):
    await seed_catalogs(db_session_factory)
    client_id = await seed_pedido_user(email=_email("client"), session_factory=db_session_factory)
    manager, _ = await _make_actor(db_session_factory, roles=("PEDIDOS",))
    product = await create_product(
        "Eliminado",
        stock=5,
        deleted=True,
        session_factory=db_session_factory,
    )
    pedido = await create_order(
        client_id,
        items=((product.id, 2),),
        session_factory=db_session_factory,
    )

    confirmed = await _advance(
        db_session_factory,
        pedido_id=pedido.id,
        nuevo_estado="CONFIRMADO",
        actor=None,
    )
    assert confirmed["estado_codigo"] == "CONFIRMADO"
    async with UnitOfWork(db_session_factory) as uow:
        assert (await uow.productos.get_by_id(product.id, incluir_eliminados=True)).stock_cantidad == 3

    cancelled = await _advance(
        db_session_factory,
        pedido_id=pedido.id,
        nuevo_estado="CANCELADO",
        actor=manager,
        motivo="Producto discontinuado",
    )
    assert cancelled["estado_codigo"] == "CANCELADO"
    async with UnitOfWork(db_session_factory) as uow:
        stored = await uow.productos.get_by_id(product.id, incluir_eliminados=True)
    assert stored.deleted_at is not None
    assert stored.stock_cantidad == 5


@pytest.mark.asyncio
async def test_system_confirmation_decrements_once_and_records_null_user(db_session_factory):
    await seed_catalogs(db_session_factory)
    client_id = await seed_pedido_user(email=_email("client"), session_factory=db_session_factory)
    product = await create_product("Milanesa", stock=10, session_factory=db_session_factory)
    pedido = await create_order(
        client_id,
        items=((product.id, 2),),
        session_factory=db_session_factory,
    )

    result = await _advance(
        db_session_factory,
        pedido_id=pedido.id,
        nuevo_estado="CONFIRMADO",
        actor=None,
    )

    assert result["estado_codigo"] == "CONFIRMADO"
    async with UnitOfWork(db_session_factory) as uow:
        stored_product = await uow.productos.get_by_id(product.id)
        history = await uow.historial_estados_pedido.list_by_pedido(pedido.id)
    assert stored_product.stock_cantidad == 8
    assert len(history) == 2
    assert history[-1].estado_desde == "PENDIENTE"
    assert history[-1].estado_nuevo == "CONFIRMADO"
    assert history[-1].usuario_id is None
    assert history[-1].motivo is None


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("estado_inicial", "objetivo"),
    [
        ("CONFIRMADO", "EN_PREP"),
        ("EN_PREP", "EN_CAMINO"),
        ("EN_CAMINO", "ENTREGADO"),
        ("CONFIRMADO", "CANCELADO"),
        ("EN_CAMINO", "CONFIRMADO"),
        ("ENTREGADO", "CONFIRMADO"),
    ],
)
async def test_system_path_rejects_any_non_confirmation_transition(
    db_session_factory, estado_inicial, objetivo
):
    await seed_catalogs(db_session_factory)
    client_id = await seed_pedido_user(email=_email("client"), session_factory=db_session_factory)
    product = await create_product("Milanesa", stock=10, session_factory=db_session_factory)
    pedido = await create_order(
        client_id,
        items=((product.id, 2),),
        estado=estado_inicial,
        session_factory=db_session_factory,
    )
    before = await _snapshot(db_session_factory, pedido.id, (product.id,))

    error = await _expect_error(
        db_session_factory,
        ConflictError,
        pedido_id=pedido.id,
        nuevo_estado=objetivo,
        actor=None,
    )

    assert error.status == 409
    assert await _snapshot(db_session_factory, pedido.id, (product.id,)) == before


@pytest.mark.asyncio
async def test_system_path_rejects_confirmation_of_non_pending_order(db_session_factory):
    await seed_catalogs(db_session_factory)
    client_id = await seed_pedido_user(email=_email("client"), session_factory=db_session_factory)
    product = await create_product("Milanesa", stock=10, session_factory=db_session_factory)
    pedido = await create_order(
        client_id,
        items=((product.id, 2),),
        session_factory=db_session_factory,
    )
    await append_transition(pedido.id, "CONFIRMADO", usuario_id=None, session_factory=db_session_factory)
    before = await _snapshot(db_session_factory, pedido.id, (product.id,))

    error = await _expect_error(
        db_session_factory,
        ConflictError,
        pedido_id=pedido.id,
        nuevo_estado="CONFIRMADO",
        actor=None,
    )

    assert error.status == 409
    assert await _snapshot(db_session_factory, pedido.id, (product.id,)) == before


@pytest.mark.asyncio
async def test_obtener_historial_returns_chronological_entries_and_actor_names(db_session_factory):
    await seed_catalogs(db_session_factory)
    owner, owner_id = await _make_actor(db_session_factory, roles=("CLIENT",))
    manager, manager_id = await _make_actor(db_session_factory, roles=("PEDIDOS",))
    async with UnitOfWork(db_session_factory) as uow:
        manager_user = await uow.usuarios.get_by_id(manager_id)
        await uow.usuarios.update(manager_user, {"nombre": "Grace", "apellido": "Hopper"})
    product = await create_product("Milanesa", stock=10, session_factory=db_session_factory)
    pedido = await create_order(
        owner_id,
        items=((product.id, 2),),
        session_factory=db_session_factory,
    )
    await _advance(db_session_factory, pedido_id=pedido.id, nuevo_estado="CONFIRMADO", actor=None)
    await _advance(db_session_factory, pedido_id=pedido.id, nuevo_estado="EN_PREP", actor=manager)

    async with UnitOfWork(db_session_factory) as uow:
        history = await obtener_historial(uow, pedido.id, manager)

    assert [(row["estado_desde"], row["estado_nuevo"]) for row in history] == [
        (None, "PENDIENTE"),
        ("PENDIENTE", "CONFIRMADO"),
        ("CONFIRMADO", "EN_PREP"),
    ]
    assert [row["actor"] for row in history] == ["Pedido Tester", "SISTEMA", "Grace Hopper"]
    assert [row["usuario_id"] for row in history] == [owner_id, None, manager_id]
    assert all(row["pedido_id"] == pedido.id for row in history)
    assert all(row["id"] > 0 for row in history)
    timestamps = [row["created_at"] for row in history]
    assert timestamps == sorted(timestamps)
    assert owner.id == owner_id


@pytest.mark.asyncio
async def test_obtener_historial_authorization(db_session_factory):
    await seed_catalogs(db_session_factory)
    owner, owner_id = await _make_actor(db_session_factory, roles=("CLIENT",))
    other, _ = await _make_actor(db_session_factory, roles=("CLIENT",))
    stock_user, _ = await _make_actor(db_session_factory, roles=("STOCK",))
    manager, _ = await _make_actor(db_session_factory, roles=("PEDIDOS",))
    admin, _ = await _make_actor(db_session_factory, roles=("ADMIN",))
    pedido = await create_order(owner_id, session_factory=db_session_factory)

    for actor in (owner, manager, admin):
        async with UnitOfWork(db_session_factory) as uow:
            history = await obtener_historial(uow, pedido.id, actor)
        assert len(history) == 1
        assert history[0]["estado_desde"] is None
        assert history[0]["estado_nuevo"] == "PENDIENTE"

    for actor in (other, stock_user):
        with pytest.raises(ForbiddenError) as exc_info:
            async with UnitOfWork(db_session_factory) as uow:
                await obtener_historial(uow, pedido.id, actor)
        assert exc_info.value.status == 403

    with pytest.raises(NotFoundError) as exc_info:
        async with UnitOfWork(db_session_factory) as uow:
            await obtener_historial(uow, 999_999, manager)
    assert exc_info.value.status == 404


@pytest.mark.asyncio
async def test_obtener_historial_resolves_soft_deleted_users_and_email_fallback(db_session_factory):
    await seed_catalogs(db_session_factory)
    owner_id = await seed_pedido_user(email=_email("deleted"), session_factory=db_session_factory)
    manager, _ = await _make_actor(db_session_factory, roles=("ADMIN",))
    async with UnitOfWork(db_session_factory) as uow:
        owner_user = await uow.usuarios.get_by_id(owner_id)
        await uow.usuarios.soft_delete(owner_user)
        blank_user = await uow.usuarios.create(
            Usuario(
                nombre="",
                apellido="",
                email=_email("fallback"),
                password_hash=TEST_PASSWORD_HASH,
            )
        )
    pedido = await create_order(owner_id, session_factory=db_session_factory)
    await append_transition(
        pedido.id,
        "CANCELADO",
        usuario_id=blank_user.id,
        motivo="Motivo de prueba",
        session_factory=db_session_factory,
    )

    async with UnitOfWork(db_session_factory) as uow:
        history = await obtener_historial(uow, pedido.id, manager)

    assert history[0]["actor"] == "Pedido Tester"
    assert history[1]["actor"] == blank_user.email
    assert history[1]["motivo"] == "Motivo de prueba"
    assert history[1]["usuario_id"] == blank_user.id


@pytest.mark.asyncio
async def test_missing_order_returns_not_found(db_session_factory):
    await seed_catalogs(db_session_factory)
    manager, _ = await _make_actor(db_session_factory, roles=("PEDIDOS",))

    error = await _expect_error(
        db_session_factory,
        NotFoundError,
        pedido_id=999_999,
        nuevo_estado="EN_PREP",
        actor=manager,
    )
    assert error.status == 404

    system_error = await _expect_error(
        db_session_factory,
        NotFoundError,
        pedido_id=999_999,
        nuevo_estado="CONFIRMADO",
        actor=None,
    )
    assert system_error.status == 404
