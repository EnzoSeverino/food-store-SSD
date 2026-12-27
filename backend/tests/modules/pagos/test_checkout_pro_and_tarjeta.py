from __future__ import annotations

import hashlib
import hmac
import time
import uuid

import pytest

from app.core.uow import UnitOfWork
from app.modules.pagos.gateway import MercadoPagoOrderResult, get_mercadopago_gateway
from app.modules.pagos.model import FormaPago
from tests.modules.pagos.conftest import PAGOS_BASE, TEST_WEBHOOK_SECRET, FakeMercadoPagoGateway
from tests.modules.pedidos.conftest import (
    PEDIDOS_BASE,
    auth_headers,
    create_order,
    create_product,
    seed_catalogs,
    seed_pedido_user,
)


def _email(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}@example.com"


async def _ensure_tarjeta_catalog() -> None:
    await seed_catalogs()
    async with UnitOfWork() as uow:
        if await uow.formas_pago.get_by_id("TARJETA") is None:
            await uow.formas_pago.create(
                FormaPago(codigo="TARJETA", descripcion="Tarjeta de crédito / débito", habilitado=True)
            )


def _sign_webhook(data_id: str, request_id: str, ts: int, secret: str = TEST_WEBHOOK_SECRET) -> str:
    manifest = f"id:{data_id.lower()};request-id:{request_id};ts:{ts};"
    digest = hmac.new(secret.encode(), manifest.encode(), hashlib.sha256).hexdigest()
    return f"ts={ts},v1={digest}"


@pytest.mark.asyncio
async def test_crear_preferencia_checkout_pro_and_reuse_pending_attempt(client, pagos_app):
    await _ensure_tarjeta_catalog()
    owner_id = await seed_pedido_user(email=_email("mp-owner"))
    product = await create_product("Milanesa", precio="200.00", stock=5)
    pedido = await create_order(owner_id, items=((product.id, 2),), forma_pago_codigo="MERCADOPAGO")

    gateway = FakeMercadoPagoGateway()
    pagos_app.dependency_overrides[get_mercadopago_gateway] = lambda: gateway

    first = await client.post(
        f"{PAGOS_BASE}/preferencia",
        headers=auth_headers(owner_id, "mp@example.com"),
        json={"pedido_id": pedido.id},
    )
    assert first.status_code == 201
    body = first.json()
    assert body["preference_id"] == "PREF-1"
    assert body["init_point"].startswith("https://www.mercadopago.com.ar")
    assert body["sandbox_init_point"].startswith("https://sandbox.mercadopago.com.ar")
    assert body["pago"]["mp_status"] == "pending"
    assert body["pago"]["mp_status_detail"] == "checkout_pro_pending"
    assert len(gateway.preferencia_calls) == 1
    assert gateway.preferencia_calls[0]["back_url"].endswith(f"/pagar/{pedido.id}/resultado")

    # Reopening Checkout Pro reuses the pending attempt instead of raising 409.
    second = await client.post(
        f"{PAGOS_BASE}/preferencia",
        headers=auth_headers(owner_id, "mp@example.com"),
        json={"pedido_id": pedido.id},
    )
    assert second.status_code == 201
    assert second.json()["pago"]["id"] == body["pago"]["id"]
    assert len(gateway.preferencia_calls) == 2


@pytest.mark.asyncio
async def test_crear_preferencia_validations(client, pagos_app):
    await _ensure_tarjeta_catalog()
    owner_id = await seed_pedido_user(email=_email("owner"))
    other_id = await seed_pedido_user(email=_email("other"))
    product = await create_product("Milanesa", precio="100.00", stock=5)
    tarjeta_order = await create_order(owner_id, items=((product.id, 1),), forma_pago_codigo="TARJETA")
    mp_order = await create_order(owner_id, items=((product.id, 1),), forma_pago_codigo="MERCADOPAGO")

    gateway = FakeMercadoPagoGateway()
    pagos_app.dependency_overrides[get_mercadopago_gateway] = lambda: gateway

    wrong_method = await client.post(
        f"{PAGOS_BASE}/preferencia",
        headers=auth_headers(owner_id, "owner@example.com"),
        json={"pedido_id": tarjeta_order.id},
    )
    assert wrong_method.status_code == 400

    foreign = await client.post(
        f"{PAGOS_BASE}/preferencia",
        headers=auth_headers(other_id, "other@example.com"),
        json={"pedido_id": mp_order.id},
    )
    assert foreign.status_code == 403


@pytest.mark.asyncio
async def test_webhook_payment_type_confirms_checkout_pro_order(client, pagos_app):
    await _ensure_tarjeta_catalog()
    owner_id = await seed_pedido_user(email=_email("cp-webhook"))
    product = await create_product("Burger Pro", precio="200.00", stock=5)
    pedido = await create_order(owner_id, items=((product.id, 2),), forma_pago_codigo="MERCADOPAGO")

    gateway = FakeMercadoPagoGateway(
        obtener_pago_result=MercadoPagoOrderResult(
            id="99887766",
            status="approved",
            status_detail="accredited",
            external_reference=str(pedido.id),
            monto=pedido.total,
            raw_status="approved",
        )
    )
    pagos_app.dependency_overrides[get_mercadopago_gateway] = lambda: gateway

    pref_resp = await client.post(
        f"{PAGOS_BASE}/preferencia",
        headers=auth_headers(owner_id, "cp@example.com"),
        json={"pedido_id": pedido.id},
    )
    assert pref_resp.status_code == 201

    ts = int(time.time())
    request_id = "req-cp-1"
    sig = _sign_webhook("99887766", request_id, ts)
    wh_resp = await client.post(
        f"{PAGOS_BASE}/webhook?data.id=99887766",
        headers={"x-request-id": request_id, "x-signature": sig},
        json={"type": "payment", "data": {"id": "99887766"}},
    )
    assert wh_resp.status_code == 200
    assert gateway.obtener_pago_calls == ["99887766"]

    async with UnitOfWork() as uow:
        updated_pedido = await uow.pedidos.get_by_id(pedido.id)
        updated_pago = await uow.pagos.get_latest_by_pedido(pedido.id)
        updated_product = await uow.productos.get_by_id(product.id)

    assert updated_pedido is not None and updated_pedido.estado_codigo == "CONFIRMADO"
    assert updated_pago is not None and updated_pago.mp_status == "approved"
    assert updated_pago.mp_payment_id == "99887766"
    assert updated_product is not None and updated_product.stock_cantidad == 3


@pytest.mark.asyncio
async def test_tarjeta_card_payment_and_manual_confirm_blocked(client, pagos_app):
    await _ensure_tarjeta_catalog()
    owner_id = await seed_pedido_user(email=_email("card-owner"))
    admin_id = await seed_pedido_user(email=_email("card-admin"), roles=("ADMIN",))
    product = await create_product("Pizza", precio="300.00", stock=5)
    pedido = await create_order(owner_id, items=((product.id, 1),), forma_pago_codigo="TARJETA")

    # Manual confirmation via PATCH /pedidos/{id}/estado is blocked with 409 for TARJETA.
    manual = await client.patch(
        f"{PEDIDOS_BASE}/{pedido.id}/estado",
        headers=auth_headers(admin_id, "admin@example.com", roles=("ADMIN",)),
        json={"nuevo_estado": "CONFIRMADO"},
    )
    assert manual.status_code == 409

    # Embedded card payment creates the order and confirms via SISTEMA when approved.
    gateway = FakeMercadoPagoGateway(status="approved", status_detail="accredited")
    pagos_app.dependency_overrides[get_mercadopago_gateway] = lambda: gateway

    pago_resp = await client.post(
        f"{PAGOS_BASE}/crear",
        headers=auth_headers(owner_id, "owner@example.com"),
        json={
            "pedido_id": pedido.id,
            "card_token": "tok-tarjeta-1",
            "payment_method_id": "visa",
            "payment_type_id": "credit_card",
            "installments": 1,
        },
    )
    assert pago_resp.status_code == 201
    assert pago_resp.json()["mp_status"] == "approved"

    async with UnitOfWork() as uow:
        updated = await uow.pedidos.get_by_id(pedido.id)
        updated_product = await uow.productos.get_by_id(product.id)
    assert updated is not None and updated.estado_codigo == "CONFIRMADO"
    assert updated_product is not None and updated_product.stock_cantidad == 4
