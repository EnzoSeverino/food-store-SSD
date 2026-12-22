from __future__ import annotations

import uuid
from decimal import Decimal

import pytest

from app.core.uow import UnitOfWork
from app.modules.pagos.gateway import (
    MercadoPagoGatewayError,
    MercadoPagoNotConfiguredError,
    get_mercadopago_gateway,
)
from app.modules.pagos.model import Pago
from tests.modules.pagos.conftest import PAGOS_BASE, FakeMercadoPagoGateway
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
    "created_at",
    "updated_at",
}


def _email(prefix: str) -> str:
    return f"{prefix.lower()}-{uuid.uuid4().hex[:8]}@example.com"


def _payload(pedido_id: int, **overrides):
    data = {
        "pedido_id": pedido_id,
        "card_token": "card-token-abc",
        "payment_method_id": "master",
        "installments": 1,
    }
    data.update(overrides)
    return data


async def _setup(
    *,
    roles: tuple[str, ...] = ("CLIENT",),
    estado: str = "PENDIENTE",
    forma_pago_codigo: str = "MERCADOPAGO",
    precio: str = "1250.00",
    stock: int = 20,
    cantidad: int = 2,
):
    await seed_catalogs()
    user_id = await seed_pedido_user(email=_email("owner"), roles=roles)
    product = await create_product("Milanesa", precio=precio, stock=stock)
    pedido = await create_order(
        user_id,
        items=((product.id, cantidad),),
        estado=estado,
        forma_pago_codigo=forma_pago_codigo,
    )
    return user_id, product, pedido


def _override(app, fake):
    app.dependency_overrides[get_mercadopago_gateway] = lambda: fake


async def _order_state(pedido_id: int):
    async with UnitOfWork() as uow:
        pedido = await uow.pedidos.get_by_id(pedido_id)
        history = await uow.historial_estados_pedido.list_by_pedido(pedido_id)
        pagos = await uow.pagos.list_by_pedido(pedido_id)
        return pedido, history, pagos


@pytest.mark.asyncio
async def test_approved_payment_confirms_order_and_decrements_stock(client, pagos_app):
    user_id, product, pedido = await _setup()
    fake = FakeMercadoPagoGateway(status="approved", status_detail="accredited", order_id="ORD-APPROVED")
    _override(pagos_app, fake)
    headers = auth_headers(user_id, "owner@example.com", roles=("CLIENT",))

    response = await client.post(
        f"{PAGOS_BASE}/crear",
        json=_payload(pedido.id, issuer_id="issuer-3", installments=1),
        headers=headers,
    )

    assert response.status_code == 201
    body = response.json()
    assert set(body) == PAGO_FIELDS
    assert body["pedido_id"] == pedido.id
    assert body["mp_payment_id"] == "ORD-APPROVED"
    assert body["mp_status"] == "approved"
    assert body["mp_status_detail"] == "accredited"
    assert body["external_reference"] == str(pedido.id)
    assert body["monto"] == 2550.0
    assert body["created_at"] and body["updated_at"]

    assert len(fake.crear_calls) == 1
    call = fake.crear_calls[0]
    assert call["pedido_id"] == pedido.id
    assert call["monto"] == Decimal("2550.00")
    assert call["card_token"] == "card-token-abc"
    assert call["payment_method_id"] == "master"
    assert call["installments"] == 1
    assert call["issuer_id"] == "issuer-3"
    assert call["payer_email"]
    uuid.UUID(call["idempotency_key"])

    pedido_db, history, pagos = await _order_state(pedido.id)
    assert pedido_db is not None and pedido_db.estado_codigo == "CONFIRMADO"
    assert [row.estado_nuevo for row in history] == ["PENDIENTE", "CONFIRMADO"]
    transition = history[-1]
    assert transition.estado_desde == "PENDIENTE"
    assert transition.usuario_id is None
    assert len(pagos) == 1
    assert pagos[0].idempotency_key == call["idempotency_key"]
    assert pagos[0].mp_payment_id == "ORD-APPROVED"
    assert pagos[0].mp_status == "approved"
    assert pagos[0].monto == Decimal("2550.00")

    async with UnitOfWork() as uow:
        refreshed_product = await uow.productos.get_by_id(product.id)
        assert refreshed_product is not None and refreshed_product.stock_cantidad == 18


@pytest.mark.asyncio
@pytest.mark.parametrize("status", ["pending", "in_process", "rejected", "cancelled"])
async def test_non_approved_result_keeps_order_pending(client, pagos_app, status):
    user_id, product, pedido = await _setup()
    fake = FakeMercadoPagoGateway(status=status, status_detail="detail-x")
    _override(pagos_app, fake)

    response = await client.post(
        f"{PAGOS_BASE}/crear",
        json=_payload(pedido.id),
        headers=auth_headers(user_id, _email("u"), roles=("CLIENT",)),
    )

    assert response.status_code == 201
    body = response.json()
    assert body["mp_status"] == status
    assert body["mp_status_detail"] == "detail-x"

    pedido_db, history, pagos = await _order_state(pedido.id)
    assert pedido_db is not None and pedido_db.estado_codigo == "PENDIENTE"
    assert len(history) == 1
    assert len(pagos) == 1 and pagos[0].mp_status == status
    async with UnitOfWork() as uow:
        refreshed_product = await uow.productos.get_by_id(product.id)
        assert refreshed_product is not None and refreshed_product.stock_cantidad == 20


@pytest.mark.asyncio
async def test_gateway_failure_returns_502_and_records_rejected_attempt(client, pagos_app):
    user_id, product, pedido = await _setup()
    fake = FakeMercadoPagoGateway(error=MercadoPagoGatewayError("boom"))
    _override(pagos_app, fake)

    response = await client.post(
        f"{PAGOS_BASE}/crear",
        json=_payload(pedido.id),
        headers=auth_headers(user_id, _email("u"), roles=("CLIENT",)),
    )

    assert response.status_code == 502
    assert response.headers["content-type"].startswith("application/problem+json")
    body = response.json()
    assert body["status"] == 502

    pedido_db, history, pagos = await _order_state(pedido.id)
    assert pedido_db is not None and pedido_db.estado_codigo == "PENDIENTE"
    assert len(history) == 1
    assert len(pagos) == 1
    assert pagos[0].mp_status == "rejected"
    assert pagos[0].mp_status_detail == "gateway_error"
    assert pagos[0].mp_payment_id is None
    async with UnitOfWork() as uow:
        refreshed_product = await uow.productos.get_by_id(product.id)
        assert refreshed_product is not None and refreshed_product.stock_cantidad == 20


@pytest.mark.asyncio
async def test_unconfigured_gateway_returns_503_and_creates_no_attempt(client, pagos_app):
    user_id, _, pedido = await _setup()

    response = await client.post(
        f"{PAGOS_BASE}/crear",
        json=_payload(pedido.id),
        headers=auth_headers(user_id, _email("u"), roles=("CLIENT",)),
    )

    assert response.status_code == 503
    assert response.headers["content-type"].startswith("application/problem+json")
    _, _, pagos = await _order_state(pedido.id)
    assert pagos == []


@pytest.mark.asyncio
async def test_unauthenticated_and_disallowed_roles_are_rejected(client, pagos_app):
    user_id, _, pedido = await _setup()
    fake = FakeMercadoPagoGateway()
    _override(pagos_app, fake)

    no_auth = await client.post(f"{PAGOS_BASE}/crear", json=_payload(pedido.id))
    assert no_auth.status_code == 401

    for role in ("STOCK", "PEDIDOS"):
        role_id = await seed_pedido_user(email=_email(role.lower()), roles=(role,))
        denied = await client.post(
            f"{PAGOS_BASE}/crear",
            json=_payload(pedido.id),
            headers=auth_headers(role_id, _email("role"), roles=(role,)),
        )
        assert denied.status_code == 403

    assert fake.crear_calls == []


@pytest.mark.asyncio
async def test_foreign_owner_is_forbidden_for_client_and_admin(client, pagos_app):
    owner_id, _, pedido = await _setup()
    fake = FakeMercadoPagoGateway()
    _override(pagos_app, fake)

    for role in ("CLIENT", "ADMIN"):
        other_id = await seed_pedido_user(email=_email(f"other-{role}"), roles=(role,))
        response = await client.post(
            f"{PAGOS_BASE}/crear",
            json=_payload(pedido.id),
            headers=auth_headers(other_id, _email("other"), roles=(role,)),
        )
        assert response.status_code == 403

    assert fake.crear_calls == []
    _, _, pagos = await _order_state(pedido.id)
    assert pagos == []


@pytest.mark.asyncio
async def test_admin_owner_can_create_payment(client, pagos_app):
    user_id, _, pedido = await _setup(roles=("ADMIN",))
    fake = FakeMercadoPagoGateway(status="pending", status_detail=None)
    _override(pagos_app, fake)

    response = await client.post(
        f"{PAGOS_BASE}/crear",
        json=_payload(pedido.id),
        headers=auth_headers(user_id, _email("admin"), roles=("ADMIN",)),
    )

    assert response.status_code == 201
    assert response.json()["mp_status"] == "pending"


@pytest.mark.asyncio
async def test_unknown_order_returns_404(client, pagos_app):
    await seed_catalogs()
    user_id = await seed_pedido_user(email=_email("u"), roles=("CLIENT",))
    fake = FakeMercadoPagoGateway()
    _override(pagos_app, fake)

    response = await client.post(
        f"{PAGOS_BASE}/crear",
        json=_payload(999999),
        headers=auth_headers(user_id, _email("u"), roles=("CLIENT",)),
    )

    assert response.status_code == 404
    assert fake.crear_calls == []


@pytest.mark.asyncio
@pytest.mark.parametrize("estado", ["CONFIRMADO", "ENTREGADO", "CANCELADO"])
async def test_non_pending_order_returns_409(client, pagos_app, estado):
    user_id, _, pedido = await _setup(estado=estado)
    fake = FakeMercadoPagoGateway()
    _override(pagos_app, fake)

    response = await client.post(
        f"{PAGOS_BASE}/crear",
        json=_payload(pedido.id),
        headers=auth_headers(user_id, _email("u"), roles=("CLIENT",)),
    )

    assert response.status_code == 409
    assert fake.crear_calls == []
    _, _, pagos = await _order_state(pedido.id)
    assert pagos == []


@pytest.mark.asyncio
@pytest.mark.parametrize("forma", ["EFECTIVO", "TRANSFERENCIA"])
async def test_non_mercadopago_order_returns_400(client, pagos_app, forma):
    user_id, _, pedido = await _setup(forma_pago_codigo=forma)
    fake = FakeMercadoPagoGateway()
    _override(pagos_app, fake)

    response = await client.post(
        f"{PAGOS_BASE}/crear",
        json=_payload(pedido.id),
        headers=auth_headers(user_id, _email("u"), roles=("CLIENT",)),
    )

    assert response.status_code == 400
    body = response.json()
    assert any(error["field"].endswith("forma_pago_codigo") for error in body["errors"])
    assert fake.crear_calls == []
    _, _, pagos = await _order_state(pedido.id)
    assert pagos == []


@pytest.mark.asyncio
@pytest.mark.parametrize("active_status", ["pending", "in_process"])
async def test_active_attempt_blocks_new_payment_with_409(client, pagos_app, active_status):
    user_id, _, pedido = await _setup()
    async with UnitOfWork() as uow:
        await uow.pagos.create(
            Pago(
                pedido_id=pedido.id,
                mp_status=active_status,
                external_reference=str(pedido.id),
                monto=pedido.total,
                idempotency_key="existing-active",
            )
        )
    fake = FakeMercadoPagoGateway()
    _override(pagos_app, fake)

    response = await client.post(
        f"{PAGOS_BASE}/crear",
        json=_payload(pedido.id),
        headers=auth_headers(user_id, _email("u"), roles=("CLIENT",)),
    )

    assert response.status_code == 409
    assert fake.crear_calls == []
    _, _, pagos = await _order_state(pedido.id)
    assert len(pagos) == 1 and pagos[0].mp_status == active_status


@pytest.mark.asyncio
async def test_raw_card_fields_and_client_idempotency_key_return_400(client, pagos_app):
    user_id, _, pedido = await _setup()
    fake = FakeMercadoPagoGateway()
    _override(pagos_app, fake)

    for extra in (
        {"card_number": "4111111111111111"},
        {"cvv": "123"},
        {"expiration": "12/2030"},
        {"idempotency_key": "client-key"},
    ):
        response = await client.post(
            f"{PAGOS_BASE}/crear",
            json={**_payload(pedido.id), **extra},
            headers=auth_headers(user_id, _email("u"), roles=("CLIENT",)),
        )
        assert response.status_code == 400
        assert response.json()["errors"]

    assert fake.crear_calls == []
    _, _, pagos = await _order_state(pedido.id)
    assert pagos == []


@pytest.mark.asyncio
async def test_service_raises_not_configured_when_gateway_is_none():
    from app.modules.pagos.schemas import CrearPagoRequest
    from app.modules.pagos.service import crear_pago
    from app.core.uow import UnitOfWork
    from app.shared.auth import AuthenticatedUser
    from app.modules.usuarios.model import Usuario

    actor = AuthenticatedUser(
        user=Usuario(id=1, nombre="A", apellido="B", email="a@example.com", password_hash="x"),
        roles=["CLIENT"],
    )
    with pytest.raises(MercadoPagoNotConfiguredError):
        await crear_pago(
            UnitOfWork,
            None,
            actor=actor,
            data=CrearPagoRequest(**_payload(1)),
        )
