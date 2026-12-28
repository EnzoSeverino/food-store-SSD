from __future__ import annotations

import uuid
from decimal import Decimal

import pytest

from app.core.uow import UnitOfWork
from app.modules.pagos.model import Pago
from tests.modules.pedidos.conftest import (
    auth_headers,
    create_order,
    create_product,
    seed_catalogs,
    seed_pedido_user,
)

PEDIDOS_BASE = "/api/v1/pedidos"

PAGO_FIELDS = {
    "id",
    "pedido_id",
    "mp_payment_id",
    "mp_status",
    "mp_status_detail",
    "external_reference",
    "monto",
    "requiere_reembolso",
    "incidencia_motivo",
    "created_at",
    "updated_at",
}


def _email(prefix: str) -> str:
    return f"{prefix.lower()}-{uuid.uuid4().hex[:8]}@example.com"


async def _setup():
    await seed_catalogs()
    user_id = await seed_pedido_user(email=_email("owner"), roles=("CLIENT",))
    product = await create_product("Milanesa", precio="1250.00", stock=20)
    pedido = await create_order(
        user_id,
        items=((product.id, 2),),
        forma_pago_codigo="MERCADOPAGO",
        notas="Tocar timbre",
    )
    return user_id, product, pedido


@pytest.mark.asyncio
async def test_detail_returns_null_pago_without_attempts_and_preserves_fields(client, pagos_app):
    user_id, product, pedido = await _setup()

    response = await client.get(
        f"{PEDIDOS_BASE}/{pedido.id}",
        headers=auth_headers(user_id, _email("owner"), roles=("CLIENT",)),
    )

    assert response.status_code == 200
    body = response.json()
    assert body["pago"] is None
    assert body["id"] == pedido.id
    assert body["estado_codigo"] == "PENDIENTE"
    assert body["forma_pago_codigo"] == "MERCADOPAGO"
    assert body["notas"] == "Tocar timbre"
    assert body["direccion_snapshot"]["calle"] == "Av. Siempre Viva"
    assert body["cliente"]["email"]
    assert len(body["items"]) == 1
    assert body["items"][0]["producto_id"] == product.id
    assert body["items"][0]["nombre_snapshot"] == "Milanesa"
    assert len(body["historial"]) == 1
    assert body["subtotal"] == 2500.0
    assert body["costo_envio"] == 50.0
    assert body["total"] == 2550.0
    assert body["created_at"] and body["updated_at"]


@pytest.mark.asyncio
async def test_detail_returns_latest_attempt_with_serialized_amount(client, pagos_app):
    user_id, product, pedido = await _setup()
    async with UnitOfWork() as uow:
        older = await uow.pagos.create(
            Pago(
                pedido_id=pedido.id,
                mp_payment_id="ORD-OLD",
                mp_status="rejected",
                mp_status_detail="cc_rejected",
                external_reference=str(pedido.id),
                monto=pedido.total,
                idempotency_key="key-old",
            )
        )
        newer = await uow.pagos.create(
            Pago(
                pedido_id=pedido.id,
                mp_payment_id="ORD-NEW",
                mp_status="approved",
                mp_status_detail="accredited",
                external_reference=str(pedido.id),
                monto=Decimal("2550.00"),
                idempotency_key="key-new",
            )
        )

    response = await client.get(
        f"{PEDIDOS_BASE}/{pedido.id}",
        headers=auth_headers(user_id, _email("owner"), roles=("CLIENT",)),
    )

    assert response.status_code == 200
    body = response.json()
    assert set(body["pago"]) == PAGO_FIELDS
    assert body["pago"]["id"] == newer.id
    assert body["pago"]["id"] != older.id
    assert body["pago"]["pedido_id"] == pedido.id
    assert body["pago"]["mp_payment_id"] == "ORD-NEW"
    assert body["pago"]["mp_status"] == "approved"
    assert body["pago"]["mp_status_detail"] == "accredited"
    assert body["pago"]["external_reference"] == str(pedido.id)
    assert body["pago"]["monto"] == 2550.0
    assert body["pago"]["created_at"] and body["pago"]["updated_at"]

    # Existing detail contract remains intact.
    assert body["items"][0]["producto_id"] == product.id
    assert body["items"][0]["subtotal"] == 2500.0
    assert body["historial"][0]["estado_nuevo"] == "PENDIENTE"
    assert body["subtotal"] == 2500.0
    assert body["costo_envio"] == 50.0
    assert body["total"] == 2550.0


@pytest.mark.asyncio
async def test_detail_pago_visible_to_management_and_hidden_from_foreign_client(client, pagos_app):
    owner_id, _, pedido = await _setup()
    async with UnitOfWork() as uow:
        await uow.pagos.create(
            Pago(
                pedido_id=pedido.id,
                mp_payment_id="ORD-1",
                mp_status="pending",
                external_reference=str(pedido.id),
                monto=pedido.total,
                idempotency_key="key-1",
            )
        )
    manager_id = await seed_pedido_user(email=_email("manager"), roles=("PEDIDOS",))
    other_id = await seed_pedido_user(email=_email("other"), roles=("CLIENT",))

    manager_response = await client.get(
        f"{PEDIDOS_BASE}/{pedido.id}",
        headers=auth_headers(manager_id, _email("manager"), roles=("PEDIDOS",)),
    )
    assert manager_response.status_code == 200
    assert manager_response.json()["pago"]["mp_status"] == "pending"

    foreign_response = await client.get(
        f"{PEDIDOS_BASE}/{pedido.id}",
        headers=auth_headers(other_id, _email("other"), roles=("CLIENT",)),
    )
    assert foreign_response.status_code == 403
    assert "pago" not in foreign_response.json()
