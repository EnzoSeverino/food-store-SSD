from __future__ import annotations

import asyncio
import uuid

import pytest
from httpx import ASGITransport, AsyncClient

from app.core.uow import UnitOfWork
from app.modules.pagos.gateway import get_mercadopago_gateway
from tests.modules.pagos.conftest import PAGOS_BASE, FakeMercadoPagoGateway
from tests.modules.pedidos.conftest import (
    auth_headers,
    create_order,
    create_product,
    seed_catalogs,
    seed_pedido_user,
)


def _email(prefix: str) -> str:
    return f"{prefix.lower()}-{uuid.uuid4().hex[:8]}@example.com"


def _payload(pedido_id: int):
    return {
        "pedido_id": pedido_id,
        "card_token": "card-token-abc",
        "payment_method_id": "master",
        "installments": 1,
    }


async def _setup():
    await seed_catalogs()
    user_id = await seed_pedido_user(email=_email("owner"), roles=("CLIENT",))
    product = await create_product("Milanesa", precio="1250.00", stock=20)
    pedido = await create_order(
        user_id,
        items=((product.id, 2),),
        forma_pago_codigo="MERCADOPAGO",
    )
    return user_id, pedido


@pytest.mark.asyncio
@pytest.mark.parametrize("first_status", ["rejected", "cancelled"])
async def test_retry_after_rejected_or_cancelled_creates_new_attempt_and_preserves_previous(
    client, pagos_app, first_status
):
    user_id, pedido = await _setup()
    fake = FakeMercadoPagoGateway(
        status=first_status,
        status_detail="declined",
        order_id=lambda call_number: f"ORD-MP-{call_number}",
    )
    pagos_app.dependency_overrides[get_mercadopago_gateway] = lambda: fake
    headers = auth_headers(user_id, _email("owner"), roles=("CLIENT",))

    first = await client.post(f"{PAGOS_BASE}/crear", json=_payload(pedido.id), headers=headers)
    assert first.status_code == 201
    first_body = first.json()
    assert first_body["mp_status"] == first_status
    assert first_body["mp_payment_id"] == "ORD-MP-1"

    async with UnitOfWork() as uow:
        pedido_row = await uow.pedidos.get_by_id(pedido.id)
        assert pedido_row is not None and pedido_row.estado_codigo == "PENDIENTE"
        first_key = (await uow.pagos.list_by_pedido(pedido.id))[0].idempotency_key

    fake.status = "approved"
    fake.status_detail = "accredited"

    second = await client.post(f"{PAGOS_BASE}/crear", json=_payload(pedido.id), headers=headers)
    assert second.status_code == 201
    second_body = second.json()
    assert second_body["mp_status"] == "approved"
    assert second_body["mp_payment_id"] == "ORD-MP-2"
    assert "idempotency_key" not in second_body

    async with UnitOfWork() as uow:
        pagos = await uow.pagos.list_by_pedido(pedido.id)
        assert len(pagos) == 2
        old, new = pagos
        assert old.id == first_body["id"]
        assert old.mp_status == first_status
        assert old.mp_payment_id == "ORD-MP-1"
        assert old.idempotency_key == first_key
        assert new.id == second_body["id"]
        assert new.mp_status == "approved"
        assert new.mp_payment_id == "ORD-MP-2"
        assert new.idempotency_key != old.idempotency_key
        uuid.UUID(new.idempotency_key)

        pedido_row = await uow.pedidos.get_by_id(pedido.id)
        assert pedido_row is not None and pedido_row.estado_codigo == "CONFIRMADO"

    assert [call["idempotency_key"] for call in fake.crear_calls] == [
        first_key,
        new.idempotency_key,
    ]
    assert len(set(call["idempotency_key"] for call in fake.crear_calls)) == 2


@pytest.mark.asyncio
async def test_keys_are_unique_across_different_orders_and_attempts(client, pagos_app):
    await seed_catalogs()
    user_id = await seed_pedido_user(email=_email("owner"), roles=("CLIENT",))
    product = await create_product("Milanesa", precio="100.00", stock=20)
    pedido_a = await create_order(user_id, items=((product.id, 1),), forma_pago_codigo="MERCADOPAGO")
    pedido_b = await create_order(user_id, items=((product.id, 1),), forma_pago_codigo="MERCADOPAGO")
    fake = FakeMercadoPagoGateway(
        status="pending",
        status_detail="waiting",
        order_id=lambda call_number: f"ORD-UNIQ-{call_number}",
    )
    pagos_app.dependency_overrides[get_mercadopago_gateway] = lambda: fake
    headers = auth_headers(user_id, _email("owner"), roles=("CLIENT",))

    response_a = await client.post(f"{PAGOS_BASE}/crear", json=_payload(pedido_a.id), headers=headers)
    response_b = await client.post(f"{PAGOS_BASE}/crear", json=_payload(pedido_b.id), headers=headers)

    assert response_a.status_code == 201 and response_b.status_code == 201
    keys = [call["idempotency_key"] for call in fake.crear_calls]
    assert len(keys) == 2
    assert len(set(keys)) == 2
    for key in keys:
        uuid.UUID(key)


@pytest.mark.asyncio
async def test_concurrent_creation_yields_one_201_one_409_and_single_gateway_call(client, pagos_app):
    user_id, pedido = await _setup()
    fake = FakeMercadoPagoGateway(
        status="pending",
        status_detail="waiting",
        order_id="ORD-RACE",
        crear_delay=0.2,
    )
    pagos_app.dependency_overrides[get_mercadopago_gateway] = lambda: fake
    headers = auth_headers(user_id, _email("owner"), roles=("CLIENT",))

    async def post_once():
        transport = ASGITransport(
            app=pagos_app,
            raise_app_exceptions=False,
            client=("127.0.0.1", 12345),
        )
        async with AsyncClient(transport=transport, base_url="http://test") as api_client:
            return await api_client.post(
                f"{PAGOS_BASE}/crear",
                json=_payload(pedido.id),
                headers=headers,
            )

    first, second = await asyncio.gather(post_once(), post_once())

    assert sorted([first.status_code, second.status_code]) == [201, 409]
    assert len(fake.crear_calls) == 1

    async with UnitOfWork() as uow:
        pagos = await uow.pagos.list_by_pedido(pedido.id)
        assert len(pagos) == 1
        assert pagos[0].mp_status == "pending"
        pedido_row = await uow.pedidos.get_by_id(pedido.id)
        assert pedido_row is not None and pedido_row.estado_codigo == "PENDIENTE"
