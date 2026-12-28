from __future__ import annotations

import asyncio
import hashlib
import hmac
import time
import uuid
from decimal import Decimal

import pytest

from app.core.uow import UnitOfWork
from app.modules.pagos.gateway import (
    MercadoPagoGatewayError,
    MercadoPagoOrderResult,
    get_mercadopago_gateway,
)
from tests.modules.pagos.conftest import (
    PAGOS_BASE,
    TEST_WEBHOOK_SECRET,
    FakeMercadoPagoGateway,
)
from tests.modules.pedidos.conftest import (
    auth_headers,
    create_order,
    create_product,
    seed_catalogs,
    seed_pedido_user,
)


def _email(prefix: str) -> str:
    return f"{prefix.lower()}-{uuid.uuid4().hex[:8]}@example.com"


def _signature(data_id: str, request_id: str, ts: int, secret: str = TEST_WEBHOOK_SECRET) -> str:
    manifest = f"id:{data_id.lower()};request-id:{request_id};ts:{ts};"
    digest = hmac.new(secret.encode("utf-8"), manifest.encode("utf-8"), hashlib.sha256).hexdigest()
    return f"ts={ts},v1={digest}"


async def _seed_mp_order(*, stock: int = 5):
    await seed_catalogs()
    owner_email = _email("owner")
    owner_id = await seed_pedido_user(email=owner_email, roles=("CLIENT",))
    product = await create_product("Burger Clasica", precio="2500.00", stock=stock)
    order = await create_order(
        owner_id,
        items=((product.id, 2),),
        estado="PENDIENTE",
        forma_pago_codigo="MERCADOPAGO",
    )
    return (owner_id, owner_email), product, order


@pytest.mark.asyncio
async def test_sync_checkout_pro_approves_payment_and_confirms_order(client, pagos_app):
    (owner_id, owner_email), product, order = await _seed_mp_order(stock=5)
    owner_headers = auth_headers(owner_id, owner_email, roles=("CLIENT",))
    gateway = FakeMercadoPagoGateway()
    pagos_app.dependency_overrides[get_mercadopago_gateway] = lambda: gateway

    pref = await client.post(
        f"{PAGOS_BASE}/preferencia",
        json={"pedido_id": order.id},
        headers=owner_headers,
    )
    assert pref.status_code == 201

    gateway.search_pago_result = MercadoPagoOrderResult(
        id="196608698989",
        status="approved",
        status_detail="accredited",
        external_reference=str(order.id),
        monto=order.total,
        raw_status="approved",
    )

    resp = await client.post(
        f"{PAGOS_BASE}/{order.id}/sincronizar",
        headers=owner_headers,
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["mp_payment_id"] == "196608698989"
    assert body["mp_status"] == "approved"
    assert body["mp_status_detail"] == "accredited"
    assert gateway.search_pago_calls == [str(order.id)]

    async with UnitOfWork(readonly=True) as uow:
        updated_order = await uow.pedidos.get_by_id(order.id)
        updated_product = await uow.productos.get_by_id(product.id)
        history = await uow.historial_estados_pedido.list_by_pedido(order.id)
    assert updated_order is not None and updated_order.estado_codigo == "CONFIRMADO"
    assert updated_product is not None and updated_product.stock_cantidad == 3
    assert history[-1].estado_nuevo == "CONFIRMADO"
    assert history[-1].usuario_id is None


@pytest.mark.asyncio
async def test_sync_with_no_mp_results_returns_current_pending_state(client, pagos_app):
    (owner_id, owner_email), product, order = await _seed_mp_order(stock=5)
    owner_headers = auth_headers(owner_id, owner_email, roles=("CLIENT",))
    gateway = FakeMercadoPagoGateway(search_pago_result=None)
    pagos_app.dependency_overrides[get_mercadopago_gateway] = lambda: gateway

    pref = await client.post(
        f"{PAGOS_BASE}/preferencia",
        json={"pedido_id": order.id},
        headers=owner_headers,
    )
    assert pref.status_code == 201

    resp = await client.post(
        f"{PAGOS_BASE}/{order.id}/sincronizar",
        headers=owner_headers,
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["mp_status"] == "pending"
    assert body["mp_status_detail"] == "checkout_pro_pending"
    assert body["mp_payment_id"] is None

    async with UnitOfWork(readonly=True) as uow:
        updated_order = await uow.pedidos.get_by_id(order.id)
        updated_product = await uow.productos.get_by_id(product.id)
    assert updated_order is not None and updated_order.estado_codigo == "PENDIENTE"
    assert updated_product is not None and updated_product.stock_cantidad == 5


@pytest.mark.asyncio
async def test_sync_terminal_payment_skips_gateway_call(client, pagos_app):
    (owner_id, owner_email), _product, order = await _seed_mp_order(stock=5)
    owner_headers = auth_headers(owner_id, owner_email, roles=("CLIENT",))
    gateway = FakeMercadoPagoGateway()
    pagos_app.dependency_overrides[get_mercadopago_gateway] = lambda: gateway

    await client.post(
        f"{PAGOS_BASE}/preferencia",
        json={"pedido_id": order.id},
        headers=owner_headers,
    )
    gateway.search_pago_result = MercadoPagoOrderResult(
        id="PAY-TERM-1",
        status="approved",
        status_detail="accredited",
        external_reference=str(order.id),
        monto=order.total,
    )
    first = await client.post(f"{PAGOS_BASE}/{order.id}/sincronizar", headers=owner_headers)
    assert first.status_code == 200
    assert len(gateway.search_pago_calls) == 1

    second = await client.post(f"{PAGOS_BASE}/{order.id}/sincronizar", headers=owner_headers)
    assert second.status_code == 200
    assert second.json()["mp_status"] == "approved"
    assert len(gateway.search_pago_calls) == 1


@pytest.mark.asyncio
async def test_sync_and_webhook_concurrent_are_idempotent(client, pagos_app):
    (owner_id, owner_email), product, order = await _seed_mp_order(stock=5)
    owner_headers = auth_headers(owner_id, owner_email, roles=("CLIENT",))
    payment_result = MercadoPagoOrderResult(
        id="PAY-RACE-1",
        status="approved",
        status_detail="accredited",
        external_reference=str(order.id),
        monto=Decimal(order.total),
        raw_status="approved",
    )
    gateway = FakeMercadoPagoGateway(
        obtener_pago_result=payment_result,
        search_pago_result=payment_result,
    )
    pagos_app.dependency_overrides[get_mercadopago_gateway] = lambda: gateway

    pref = await client.post(
        f"{PAGOS_BASE}/preferencia",
        json={"pedido_id": order.id},
        headers=owner_headers,
    )
    assert pref.status_code == 201

    ts = int(time.time())
    request_id = f"req-{uuid.uuid4().hex[:8]}"
    sig = _signature(payment_result.id, request_id, ts)

    sync_resp, hook_resp = await asyncio.gather(
        client.post(f"{PAGOS_BASE}/{order.id}/sincronizar", headers=owner_headers),
        client.post(
            f"{PAGOS_BASE}/webhook?data.id={payment_result.id}&type=payment",
            json={"type": "payment", "data": {"id": payment_result.id}},
            headers={"x-signature": sig, "x-request-id": request_id},
        ),
    )
    assert sync_resp.status_code == 200
    assert sync_resp.json()["mp_status"] == "approved"
    assert hook_resp.status_code == 200

    async with UnitOfWork(readonly=True) as uow:
        updated_order = await uow.pedidos.get_by_id(order.id)
        updated_product = await uow.productos.get_by_id(product.id)
        history = await uow.historial_estados_pedido.list_by_pedido(order.id)
    assert updated_order is not None and updated_order.estado_codigo == "CONFIRMADO"
    assert updated_product is not None and updated_product.stock_cantidad == 3
    confirmations = [h for h in history if h.estado_nuevo == "CONFIRMADO"]
    assert len(confirmations) == 1


@pytest.mark.asyncio
async def test_sync_rbac_and_errors(client, pagos_app):
    (owner_id, owner_email), _product, order = await _seed_mp_order(stock=5)
    other_email = _email("other")
    stock_email = _email("stock")
    pedidos_email = _email("pedidos")
    admin_email = _email("admin")
    other_id = await seed_pedido_user(email=other_email, roles=("CLIENT",))
    stock_id = await seed_pedido_user(email=stock_email, roles=("STOCK",))
    pedidos_id = await seed_pedido_user(email=pedidos_email, roles=("PEDIDOS",))
    admin_id = await seed_pedido_user(email=admin_email, roles=("ADMIN",))

    owner_headers = auth_headers(owner_id, owner_email, roles=("CLIENT",))
    gateway = FakeMercadoPagoGateway()
    pagos_app.dependency_overrides[get_mercadopago_gateway] = lambda: gateway

    no_pago = await client.post(f"{PAGOS_BASE}/{order.id}/sincronizar", headers=owner_headers)
    assert no_pago.status_code == 404

    await client.post(
        f"{PAGOS_BASE}/preferencia",
        json={"pedido_id": order.id},
        headers=owner_headers,
    )

    assert (
        await client.post(
            f"{PAGOS_BASE}/{order.id}/sincronizar",
            headers=auth_headers(other_id, other_email, roles=("CLIENT",)),
        )
    ).status_code == 403
    assert (
        await client.post(
            f"{PAGOS_BASE}/{order.id}/sincronizar",
            headers=auth_headers(stock_id, stock_email, roles=("STOCK",)),
        )
    ).status_code == 403
    assert (
        await client.post(
            f"{PAGOS_BASE}/999999/sincronizar",
            headers=auth_headers(admin_id, admin_email, roles=("ADMIN",)),
        )
    ).status_code == 404
    assert (
        await client.post(
            f"{PAGOS_BASE}/{order.id}/sincronizar",
            headers=auth_headers(pedidos_id, pedidos_email, roles=("PEDIDOS",)),
        )
    ).status_code == 200
    assert (
        await client.post(
            f"{PAGOS_BASE}/{order.id}/sincronizar",
            headers=auth_headers(admin_id, admin_email, roles=("ADMIN",)),
        )
    ).status_code == 200

    gateway.search_pago_error = MercadoPagoGatewayError("boom")
    err_resp = await client.post(f"{PAGOS_BASE}/{order.id}/sincronizar", headers=owner_headers)
    assert err_resp.status_code == 502
