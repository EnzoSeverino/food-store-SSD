from __future__ import annotations

import uuid
from decimal import Decimal

import pytest

from app.core.uow import UnitOfWork
from app.modules.pagos.model import Pago
from tests.modules.pagos.conftest import PAGOS_BASE
from tests.modules.pedidos.conftest import (
    auth_headers,
    create_order,
    create_product,
    seed_catalogs,
    seed_pedido_user,
)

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


async def _setup(*, with_attempts: bool = True, roles: tuple[str, ...] = ("CLIENT",)):
    await seed_catalogs()
    user_id = await seed_pedido_user(email=_email("owner"), roles=roles)
    product = await create_product("Milanesa", precio="1250.00", stock=20)
    pedido = await create_order(
        user_id,
        items=((product.id, 2),),
        forma_pago_codigo="MERCADOPAGO",
    )
    attempts: list[Pago] = []
    if with_attempts:
        async with UnitOfWork() as uow:
            older = await uow.pagos.create(
                Pago(
                    pedido_id=pedido.id,
                    mp_payment_id="ORD-OLD",
                    mp_status="rejected",
                    mp_status_detail="cc_rejected_insufficient_amount",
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
                    monto=pedido.total,
                    idempotency_key="key-new",
                )
            )
            attempts = [older, newer]
    return user_id, pedido, attempts


@pytest.mark.asyncio
async def test_owner_reads_latest_attempt(client, pagos_app):
    user_id, pedido, attempts = await _setup()

    response = await client.get(
        f"{PAGOS_BASE}/{pedido.id}",
        headers=auth_headers(user_id, _email("owner"), roles=("CLIENT",)),
    )

    assert response.status_code == 200
    body = response.json()
    assert set(body) == PAGO_FIELDS
    assert body["id"] == attempts[-1].id
    assert body["mp_status"] == "approved"
    assert body["mp_status_detail"] == "accredited"
    assert body["mp_payment_id"] == "ORD-NEW"
    assert body["monto"] == 2550.0
    assert body["updated_at"]


@pytest.mark.asyncio
@pytest.mark.parametrize("role", ["PEDIDOS", "ADMIN"])
async def test_management_roles_read_any_order_payment(client, pagos_app, role):
    _, pedido, attempts = await _setup()
    manager_id = await seed_pedido_user(email=_email(role.lower()), roles=(role,))

    response = await client.get(
        f"{PAGOS_BASE}/{pedido.id}",
        headers=auth_headers(manager_id, _email("manager"), roles=(role,)),
    )

    assert response.status_code == 200
    assert response.json()["id"] == attempts[-1].id


@pytest.mark.asyncio
async def test_foreign_client_and_stock_role_are_forbidden(client, pagos_app):
    _, pedido, _ = await _setup()
    other_id = await seed_pedido_user(email=_email("other"), roles=("CLIENT",))
    stock_id = await seed_pedido_user(email=_email("stock"), roles=("STOCK",))

    foreign = await client.get(
        f"{PAGOS_BASE}/{pedido.id}",
        headers=auth_headers(other_id, _email("other"), roles=("CLIENT",)),
    )
    assert foreign.status_code == 403
    assert "mp_status" not in foreign.json()

    stock = await client.get(
        f"{PAGOS_BASE}/{pedido.id}",
        headers=auth_headers(stock_id, _email("stock"), roles=("STOCK",)),
    )
    assert stock.status_code == 403
    assert "mp_status" not in stock.json()


@pytest.mark.asyncio
async def test_unauthenticated_request_is_rejected(client, pagos_app):
    _, pedido, _ = await _setup()

    response = await client.get(f"{PAGOS_BASE}/{pedido.id}")

    assert response.status_code == 401


@pytest.mark.asyncio
async def test_order_without_attempts_returns_404(client, pagos_app):
    user_id, pedido, _ = await _setup(with_attempts=False)

    response = await client.get(
        f"{PAGOS_BASE}/{pedido.id}",
        headers=auth_headers(user_id, _email("owner"), roles=("CLIENT",)),
    )

    assert response.status_code == 404
    assert response.json()["status"] == 404


@pytest.mark.asyncio
async def test_unknown_order_returns_404(client, pagos_app):
    await seed_catalogs()
    user_id = await seed_pedido_user(email=_email("owner"), roles=("CLIENT",))

    response = await client.get(
        f"{PAGOS_BASE}/999999",
        headers=auth_headers(user_id, _email("owner"), roles=("CLIENT",)),
    )

    assert response.status_code == 404


@pytest.mark.asyncio
async def test_latest_attempt_selected_after_retries(client, pagos_app):
    user_id, pedido, _ = await _setup(with_attempts=False)
    async with UnitOfWork() as uow:
        for index in range(3):
            await uow.pagos.create(
                Pago(
                    pedido_id=pedido.id,
                    mp_payment_id=f"ORD-{index}",
                    mp_status="rejected" if index < 2 else "cancelled",
                    mp_status_detail=f"detail-{index}",
                    external_reference=str(pedido.id),
                    monto=Decimal("2550.00"),
                    idempotency_key=f"key-{index}",
                )
            )

    response = await client.get(
        f"{PAGOS_BASE}/{pedido.id}",
        headers=auth_headers(user_id, _email("owner"), roles=("CLIENT",)),
    )

    assert response.status_code == 200
    body = response.json()
    assert body["mp_status"] == "cancelled"
    assert body["mp_status_detail"] == "detail-2"
    assert body["mp_payment_id"] == "ORD-2"
