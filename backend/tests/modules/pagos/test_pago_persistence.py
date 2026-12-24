from __future__ import annotations

from decimal import Decimal

import pytest
from sqlalchemy.exc import IntegrityError

from app.core.uow import UnitOfWork
from app.modules.pagos.model import Pago
from tests.modules.pedidos.conftest import (
    create_order,
    seed_catalogs,
    seed_pedido_user,
)


async def _setup_orders(session_factory, count: int = 1):
    await seed_catalogs(session_factory)
    user_id = await seed_pedido_user(
        email=f"pagos-{id(session_factory)}@example.com",
        session_factory=session_factory,
    )
    orders = []
    for _ in range(count):
        orders.append(
            await create_order(
                user_id,
                forma_pago_codigo="MERCADOPAGO",
                session_factory=session_factory,
            )
        )
    return user_id, orders


@pytest.mark.asyncio
async def test_pago_row_persists_canonical_fields_and_repository_queries(db_session_factory):
    _, [pedido] = await _setup_orders(db_session_factory)

    async with UnitOfWork(db_session_factory) as uow:
        pago = await uow.pagos.create(
            Pago(
                pedido_id=pedido.id,
                mp_payment_id="ORD-1",
                mp_status="pending",
                mp_status_detail="waiting",
                external_reference=str(pedido.id),
                monto=Decimal("2550.00"),
                idempotency_key="key-1",
            )
        )
        pago_id = pago.id

    assert pago_id is not None
    async with UnitOfWork(db_session_factory) as uow:
        stored = await uow.pagos.get_by_id(pago_id)
        assert stored is not None
        assert stored.monto == Decimal("2550.00")
        assert stored.mp_status == "pending"
        assert stored.external_reference == str(pedido.id)
        assert stored.created_at is not None
        assert stored.updated_at is not None

        assert [row.id for row in await uow.pagos.list_by_pedido(pedido.id)] == [pago_id]
        assert (await uow.pagos.get_latest_by_pedido(pedido.id)).id == pago_id
        assert (await uow.pagos.get_by_mp_payment_id("ORD-1")).id == pago_id
        assert (await uow.pagos.get_by_mp_payment_id("missing")) is None
        assert (await uow.pagos.get_by_mp_payment_id_for_update("ORD-1")).id == pago_id
        assert (await uow.pagos.get_for_update(pago_id)).id == pago_id
        active = await uow.pagos.get_active_for_pedido(pedido.id)
        assert active is not None and active.id == pago_id


@pytest.mark.asyncio
async def test_latest_by_pedido_selects_newest_attempt(db_session_factory):
    _, [pedido] = await _setup_orders(db_session_factory)

    async with UnitOfWork(db_session_factory) as uow:
        first = await uow.pagos.create(
            Pago(
                pedido_id=pedido.id,
                mp_payment_id="ORD-OLD",
                mp_status="rejected",
                external_reference=str(pedido.id),
                monto=Decimal("50.00"),
                idempotency_key="key-old",
            )
        )
        second = await uow.pagos.create(
            Pago(
                pedido_id=pedido.id,
                mp_payment_id="ORD-NEW",
                mp_status="approved",
                external_reference=str(pedido.id),
                monto=Decimal("50.00"),
                idempotency_key="key-new",
            )
        )

    async with UnitOfWork(db_session_factory) as uow:
        rows = await uow.pagos.list_by_pedido(pedido.id)
        assert [row.id for row in rows] == [first.id, second.id]
        latest = await uow.pagos.get_latest_by_pedido(pedido.id)
        assert latest is not None and latest.id == second.id
        assert await uow.pagos.get_active_for_pedido(pedido.id) is None


@pytest.mark.asyncio
async def test_partial_unique_active_attempt_rejects_second_active_row(db_session_factory):
    _, [pedido] = await _setup_orders(db_session_factory)

    with pytest.raises(IntegrityError):
        async with UnitOfWork(db_session_factory) as uow:
            await uow.pagos.create(
                Pago(
                    pedido_id=pedido.id,
                    mp_status="pending",
                    external_reference=str(pedido.id),
                    monto=Decimal("50.00"),
                    idempotency_key="active-1",
                )
            )
            await uow.pagos.create(
                Pago(
                    pedido_id=pedido.id,
                    mp_status="in_process",
                    external_reference=str(pedido.id),
                    monto=Decimal("50.00"),
                    idempotency_key="active-2",
                )
            )


@pytest.mark.asyncio
async def test_unique_idempotency_key_and_mp_payment_id(db_session_factory):
    _, [pedido_a, pedido_b] = await _setup_orders(db_session_factory, count=2)

    with pytest.raises(IntegrityError):
        async with UnitOfWork(db_session_factory) as uow:
            await uow.pagos.create(
                Pago(
                    pedido_id=pedido_a.id,
                    mp_payment_id="ORD-DUP",
                    mp_status="rejected",
                    external_reference=str(pedido_a.id),
                    monto=Decimal("50.00"),
                    idempotency_key="same-key",
                )
            )
            await uow.pagos.create(
                Pago(
                    pedido_id=pedido_b.id,
                    mp_payment_id="ORD-OTHER",
                    mp_status="rejected",
                    external_reference=str(pedido_b.id),
                    monto=Decimal("50.00"),
                    idempotency_key="same-key",
                )
            )

    with pytest.raises(IntegrityError):
        async with UnitOfWork(db_session_factory) as uow:
            await uow.pagos.create(
                Pago(
                    pedido_id=pedido_a.id,
                    mp_payment_id="ORD-DUP",
                    mp_status="rejected",
                    external_reference=str(pedido_a.id),
                    monto=Decimal("50.00"),
                    idempotency_key="key-1",
                )
            )
            await uow.pagos.create(
                Pago(
                    pedido_id=pedido_b.id,
                    mp_payment_id="ORD-DUP",
                    mp_status="rejected",
                    external_reference=str(pedido_b.id),
                    monto=Decimal("50.00"),
                    idempotency_key="key-2",
                )
            )


@pytest.mark.asyncio
async def test_check_constraints_for_status_and_amount(db_session_factory):
    _, [pedido] = await _setup_orders(db_session_factory)

    with pytest.raises(IntegrityError):
        async with UnitOfWork(db_session_factory) as uow:
            await uow.pagos.create(
                Pago(
                    pedido_id=pedido.id,
                    mp_status="unknown",
                    external_reference=str(pedido.id),
                    monto=Decimal("50.00"),
                    idempotency_key="bad-status",
                )
            )

    with pytest.raises(IntegrityError):
        async with UnitOfWork(db_session_factory) as uow:
            await uow.pagos.create(
                Pago(
                    pedido_id=pedido.id,
                    mp_status="rejected",
                    external_reference=str(pedido.id),
                    monto=Decimal("-1.00"),
                    idempotency_key="bad-amount",
                )
            )


@pytest.mark.asyncio
async def test_partial_unique_approved_attempt_rejects_second_approved_row(db_session_factory):
    _, [pedido] = await _setup_orders(db_session_factory)

    with pytest.raises(IntegrityError):
        async with UnitOfWork(db_session_factory) as uow:
            await uow.pagos.create(
                Pago(
                    pedido_id=pedido.id,
                    mp_payment_id="ORD-APP-1",
                    mp_status="approved",
                    external_reference=str(pedido.id),
                    monto=Decimal("50.00"),
                    idempotency_key="approved-1",
                )
            )
            await uow.pagos.create(
                Pago(
                    pedido_id=pedido.id,
                    mp_payment_id="ORD-APP-2",
                    mp_status="approved",
                    external_reference=str(pedido.id),
                    monto=Decimal("50.00"),
                    idempotency_key="approved-2",
                )
            )
