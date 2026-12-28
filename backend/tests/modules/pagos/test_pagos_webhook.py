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
    MercadoPagoOrderResult,
    get_mercadopago_gateway,
)
from app.modules.pagos.model import Pago
from app.modules.pagos.service import procesar_notificacion_pago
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


def _signature(data_id: str | None, request_id: str | None, ts: int, secret: str = TEST_WEBHOOK_SECRET) -> str:
    parts = []
    if data_id:
        parts.append(f"id:{data_id.lower()}")
    if request_id:
        parts.append(f"request-id:{request_id}")
    parts.append(f"ts:{ts}")
    manifest = ";".join(parts) + ";"
    digest = hmac.new(secret.encode("utf-8"), manifest.encode("utf-8"), hashlib.sha256).hexdigest()
    return f"ts={ts},v1={digest}"


def _webhook_headers(
    data_id: str,
    *,
    secret: str = TEST_WEBHOOK_SECRET,
    ts: int | None = None,
    request_id: str = "req-1",
    signature: str | None = "__auto__",
) -> dict[str, str]:
    headers: dict[str, str] = {}
    if request_id is not None:
        headers["x-request-id"] = request_id
    if signature == "__auto__":
        if ts is None:
            ts = int(time.time())
        headers["x-signature"] = _signature(data_id, request_id, ts, secret=secret)
    elif signature is not None:
        headers["x-signature"] = signature
    return headers


def _webhook_payload(data_id: str, *, notification_type: str | None = "order", status: str = "approved"):
    payload: dict = {"data": {"id": data_id}, "status": status}
    if notification_type is not None:
        payload["type"] = notification_type
    return payload


async def _setup(*, estado: str = "PENDIENTE", with_attempt: bool = True):
    await seed_catalogs()
    user_id = await seed_pedido_user(email=_email("owner"), roles=("CLIENT",))
    product = await create_product("Milanesa", precio="1250.00", stock=20)
    pedido = await create_order(
        user_id,
        items=((product.id, 2),),
        estado=estado,
        forma_pago_codigo="MERCADOPAGO",
    )
    attempt = None
    if with_attempt:
        async with UnitOfWork() as uow:
            attempt = await uow.pagos.create(
                Pago(
                    pedido_id=pedido.id,
                    mp_payment_id="ORD-PENDING",
                    mp_status="pending",
                    external_reference=str(pedido.id),
                    monto=pedido.total,
                    idempotency_key="key-attempt",
                )
            )
    return user_id, product, pedido, attempt


def _result(
    order_id: str,
    *,
    status: str = "approved",
    detail: str | None = "accredited",
    external_reference: str | None = None,
) -> MercadoPagoOrderResult:
    return MercadoPagoOrderResult(
        id=order_id,
        status=status,
        status_detail=detail,
        external_reference=external_reference,
        monto=Decimal("2550.00"),
    )


async def _db_state(pedido_id: int):
    async with UnitOfWork() as uow:
        pedido = await uow.pedidos.get_by_id(pedido_id)
        history = await uow.historial_estados_pedido.list_by_pedido(pedido_id)
        pagos = await uow.pagos.list_by_pedido(pedido_id)
        return pedido, history, pagos


async def _stock(producto_id: int) -> int:
    async with UnitOfWork() as uow:
        producto = await uow.productos.get_by_id(producto_id)
        assert producto is not None
        return producto.stock_cantidad


def _override_gateway(app, fake):
    app.dependency_overrides[get_mercadopago_gateway] = lambda: fake


@pytest.mark.asyncio
async def test_invalid_missing_and_malformed_signatures_return_401_without_changes(client, pagos_app):
    _, _, pedido, attempt = await _setup()
    fake = FakeMercadoPagoGateway(obtener_result=_result("ORD-PENDING", external_reference=str(pedido.id)))
    _override_gateway(pagos_app, fake)

    url = f"{PAGOS_BASE}/webhook"
    params = {"data.id": "ORD-PENDING"}

    wrong_secret = await client.post(
        url,
        params=params,
        json=_webhook_payload("ORD-PENDING"),
        headers=_webhook_headers("ORD-PENDING", secret="wrong-secret"),
    )
    assert wrong_secret.status_code == 401
    assert wrong_secret.headers["content-type"].startswith("application/problem+json")

    malformed = await client.post(
        url,
        params=params,
        json=_webhook_payload("ORD-PENDING"),
        headers=_webhook_headers("ORD-PENDING", signature="ts=abc,v1=deadbeef"),
    )
    assert malformed.status_code == 401

    missing = await client.post(
        url,
        params=params,
        json=_webhook_payload("ORD-PENDING"),
        headers=_webhook_headers("ORD-PENDING", signature=None),
    )
    assert missing.status_code == 401

    expired = await client.post(
        url,
        params=params,
        json=_webhook_payload("ORD-PENDING"),
        headers=_webhook_headers("ORD-PENDING", ts=int(time.time()) - 3600),
    )
    assert expired.status_code == 401

    assert fake.obtener_calls == []
    pedido_db, history, pagos = await _db_state(pedido.id)
    assert pedido_db is not None and pedido_db.estado_codigo == "PENDIENTE"
    assert len(history) == 1
    assert len(pagos) == 1 and pagos[0].mp_status == "pending"
    assert pagos[0].id == attempt.id


@pytest.mark.asyncio
async def test_payload_status_is_ignored_and_real_status_updates_only_payment(client, pagos_app):
    _, _, pedido, _ = await _setup()
    fake = FakeMercadoPagoGateway(
        obtener_result=_result(
            "ORD-PENDING",
            status="rejected",
            detail="cc_rejected_other_reason",
            external_reference=str(pedido.id),
        )
    )
    _override_gateway(pagos_app, fake)

    response = await client.post(
        f"{PAGOS_BASE}/webhook",
        params={"data.id": "ORD-PENDING"},
        json=_webhook_payload("ORD-PENDING", status="approved"),
        headers=_webhook_headers("ORD-PENDING"),
    )

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    assert fake.obtener_calls == ["ORD-PENDING"]
    pedido_db, history, pagos = await _db_state(pedido.id)
    assert pagos[0].mp_status == "rejected"
    assert pagos[0].mp_status_detail == "cc_rejected_other_reason"
    assert pedido_db is not None and pedido_db.estado_codigo == "PENDIENTE"
    assert len(history) == 1


@pytest.mark.asyncio
async def test_approved_webhook_confirms_order_decrements_stock_and_writes_sistema_history(client, pagos_app):
    user_id, product, pedido, _ = await _setup()
    fake = FakeMercadoPagoGateway(
        obtener_result=_result("ORD-PENDING", external_reference=str(pedido.id))
    )
    _override_gateway(pagos_app, fake)

    response = await client.post(
        f"{PAGOS_BASE}/webhook",
        params={"data.id": "ORD-PENDING"},
        json=_webhook_payload("ORD-PENDING"),
        headers=_webhook_headers("ORD-PENDING"),
    )

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}

    pedido_db, history, pagos = await _db_state(pedido.id)
    assert pagos[0].mp_status == "approved"
    assert pagos[0].mp_status_detail == "accredited"
    assert pedido_db is not None and pedido_db.estado_codigo == "CONFIRMADO"
    assert await _stock(product.id) == 18
    assert [row.estado_nuevo for row in history] == ["PENDIENTE", "CONFIRMADO"]
    assert history[-1].usuario_id is None

    historial_response = await client.get(
        f"/api/v1/pedidos/{pedido.id}/historial",
        headers=auth_headers(user_id, _email("owner"), roles=("CLIENT",)),
    )
    assert historial_response.status_code == 200
    assert historial_response.json()[-1]["actor"] == "SISTEMA"


@pytest.mark.asyncio
@pytest.mark.parametrize("status", ["rejected", "pending", "in_process", "cancelled"])
async def test_non_approved_webhook_updates_attempt_only(client, pagos_app, status):
    _, product, pedido, _ = await _setup()
    fake = FakeMercadoPagoGateway(
        obtener_result=_result(
            "ORD-PENDING",
            status=status,
            detail=f"detail-{status}",
            external_reference=str(pedido.id),
        )
    )
    _override_gateway(pagos_app, fake)

    response = await client.post(
        f"{PAGOS_BASE}/webhook",
        params={"data.id": "ORD-PENDING"},
        json=_webhook_payload("ORD-PENDING"),
        headers=_webhook_headers("ORD-PENDING"),
    )

    assert response.status_code == 200
    pedido_db, history, pagos = await _db_state(pedido.id)
    assert pagos[0].mp_status == status
    assert pagos[0].mp_status_detail == f"detail-{status}"
    assert pedido_db is not None and pedido_db.estado_codigo == "PENDIENTE"
    assert await _stock(product.id) == 20
    assert len(history) == 1


@pytest.mark.asyncio
async def test_unknown_resource_and_unmatched_external_reference_are_ignored(client, pagos_app):
    _, _, pedido, _ = await _setup(with_attempt=False)
    fake = FakeMercadoPagoGateway(
        obtener_callback=lambda order_id: (
            _result(order_id, external_reference=str(pedido.id)) if order_id == "ORD-UNMATCHED" else None
        )
    )
    _override_gateway(pagos_app, fake)

    unknown = await client.post(
        f"{PAGOS_BASE}/webhook",
        params={"data.id": "ORD-MISSING"},
        json=_webhook_payload("ORD-MISSING"),
        headers=_webhook_headers("ORD-MISSING"),
    )
    assert unknown.status_code == 200
    assert unknown.json() == {"status": "ok"}

    unmatched = await client.post(
        f"{PAGOS_BASE}/webhook",
        params={"data.id": "ORD-UNMATCHED"},
        json=_webhook_payload("ORD-UNMATCHED"),
        headers=_webhook_headers("ORD-UNMATCHED"),
    )
    assert unmatched.status_code == 200

    assert fake.obtener_calls == ["ORD-MISSING", "ORD-UNMATCHED"]
    pedido_db, history, pagos = await _db_state(pedido.id)
    assert pagos == []
    assert pedido_db is not None and pedido_db.estado_codigo == "PENDIENTE"
    assert len(history) == 1


@pytest.mark.asyncio
async def test_unsupported_notification_type_is_acknowledged_without_processing(client, pagos_app):
    _, _, pedido, _ = await _setup()
    fake = FakeMercadoPagoGateway(
        obtener_result=_result("ORD-PENDING", external_reference=str(pedido.id))
    )
    _override_gateway(pagos_app, fake)

    response = await client.post(
        f"{PAGOS_BASE}/webhook",
        params={"data.id": "ORD-PENDING"},
        json=_webhook_payload("ORD-PENDING", notification_type="merchant_order"),
        headers=_webhook_headers("ORD-PENDING"),
    )

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    assert fake.obtener_calls == []
    _, _, pagos = await _db_state(pedido.id)
    assert pagos[0].mp_status == "pending"


@pytest.mark.asyncio
async def test_approved_webhook_on_cancelled_order_leaves_order_unchanged(client, pagos_app):
    _, product, pedido, _ = await _setup(estado="CANCELADO")
    fake = FakeMercadoPagoGateway(
        obtener_result=_result("ORD-PENDING", external_reference=str(pedido.id))
    )
    _override_gateway(pagos_app, fake)

    response = await client.post(
        f"{PAGOS_BASE}/webhook",
        params={"data.id": "ORD-PENDING"},
        json=_webhook_payload("ORD-PENDING"),
        headers=_webhook_headers("ORD-PENDING"),
    )

    assert response.status_code == 200
    pedido_db, history, pagos = await _db_state(pedido.id)
    assert pagos[0].mp_status == "approved"
    assert pagos[0].mp_status_detail == "accredited"
    assert pagos[0].requiere_reembolso is True
    assert "CANCELADO" in (pagos[0].incidencia_motivo or "")
    assert pedido_db is not None and pedido_db.estado_codigo == "CANCELADO"
    assert await _stock(product.id) == 20
    assert len(history) == 1


@pytest.mark.asyncio
async def test_duplicate_approved_webhook_confirms_once(client, pagos_app):
    _, product, pedido, _ = await _setup()
    fake = FakeMercadoPagoGateway(
        obtener_result=_result("ORD-PENDING", external_reference=str(pedido.id))
    )
    _override_gateway(pagos_app, fake)

    url = f"{PAGOS_BASE}/webhook"
    params = {"data.id": "ORD-PENDING"}
    body = _webhook_payload("ORD-PENDING")
    headers = _webhook_headers("ORD-PENDING")

    first = await client.post(url, params=params, json=body, headers=headers)
    second = await client.post(url, params=params, json=body, headers=headers)

    assert first.status_code == 200 and second.status_code == 200
    assert fake.obtener_calls == ["ORD-PENDING", "ORD-PENDING"]
    pedido_db, history, pagos = await _db_state(pedido.id)
    assert pedido_db is not None and pedido_db.estado_codigo == "CONFIRMADO"
    assert len(pagos) == 1 and pagos[0].mp_status == "approved"
    assert await _stock(product.id) == 18
    confirmation_rows = [row for row in history if row.estado_nuevo == "CONFIRMADO"]
    assert len(confirmation_rows) == 1
    assert len(history) == 2


@pytest.mark.asyncio
async def test_concurrent_approved_notifications_confirm_once(client, pagos_app):
    _, product, pedido, _ = await _setup()
    fake = FakeMercadoPagoGateway(
        obtener_result=_result("ORD-PENDING", external_reference=str(pedido.id))
    )

    await asyncio.gather(
        procesar_notificacion_pago("ORD-PENDING", gateway=fake),
        procesar_notificacion_pago("ORD-PENDING", gateway=fake),
    )

    pedido_db, history, pagos = await _db_state(pedido.id)
    assert pedido_db is not None and pedido_db.estado_codigo == "CONFIRMADO"
    assert await _stock(product.id) == 18
    assert len(pagos) == 1 and pagos[0].mp_status == "approved"
    assert [row.estado_nuevo for row in history] == ["PENDIENTE", "CONFIRMADO"]
    assert len([row for row in history if row.estado_nuevo == "CONFIRMADO"]) == 1


@pytest.mark.asyncio
async def test_webhook_race_before_mp_payment_id_is_persisted(client, pagos_app):
    await seed_catalogs()
    user_id = await seed_pedido_user(email=_email("owner"), roles=("CLIENT",))
    product = await create_product("Milanesa", precio="1250.00", stock=20)
    pedido = await create_order(
        user_id,
        items=((product.id, 2),),
        forma_pago_codigo="MERCADOPAGO",
    )
    async with UnitOfWork() as uow:
        await uow.pagos.create(
            Pago(
                pedido_id=pedido.id,
                mp_payment_id=None,
                mp_status="pending",
                external_reference=str(pedido.id),
                monto=pedido.total,
                idempotency_key="key-race",
            )
        )

    fake = FakeMercadoPagoGateway(
        obtener_result=_result(
            "ORD-RACE",
            status="approved",
            detail="accredited",
            external_reference=str(pedido.id),
        )
    )
    _override_gateway(pagos_app, fake)

    response = await client.post(
        f"{PAGOS_BASE}/webhook",
        params={"data.id": "ORD-RACE"},
        json=_webhook_payload("ORD-RACE"),
        headers=_webhook_headers("ORD-RACE"),
    )

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    pedido_db, history, pagos = await _db_state(pedido.id)
    assert len(pagos) == 1
    assert pagos[0].mp_payment_id == "ORD-RACE"
    assert pagos[0].mp_status == "approved"
    assert pagos[0].mp_status_detail == "accredited"
    assert pedido_db is not None and pedido_db.estado_codigo == "CONFIRMADO"
    assert await _stock(product.id) == 18
    assert len([row for row in history if row.estado_nuevo == "CONFIRMADO"]) == 1


@pytest.mark.asyncio
async def test_late_notification_for_old_attempt_is_isolated(client, pagos_app):
    await seed_catalogs()
    user_id = await seed_pedido_user(email=_email("owner"), roles=("CLIENT",))
    product = await create_product("Milanesa", precio="1250.00", stock=20)
    pedido = await create_order(
        user_id,
        items=((product.id, 2),),
        forma_pago_codigo="MERCADOPAGO",
    )
    async with UnitOfWork() as uow:
        old = await uow.pagos.create(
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
                mp_status="pending",
                external_reference=str(pedido.id),
                monto=pedido.total,
                idempotency_key="key-new",
            )
        )

    fake = FakeMercadoPagoGateway(
        obtener_result=_result(
            "ORD-OLD",
            status="approved",
            detail="accredited",
            external_reference=str(pedido.id),
        )
    )
    _override_gateway(pagos_app, fake)

    response = await client.post(
        f"{PAGOS_BASE}/webhook",
        params={"data.id": "ORD-OLD"},
        json=_webhook_payload("ORD-OLD"),
        headers=_webhook_headers("ORD-OLD"),
    )

    assert response.status_code == 200
    assert fake.obtener_calls == ["ORD-OLD"]
    pedido_db, history, pagos = await _db_state(pedido.id)
    by_id = {pago.id: pago for pago in pagos}
    # P0-04 monotonic guard: rejected terminal state is NOT overwritten to approved.
    assert by_id[old.id].mp_status == "rejected"
    assert by_id[old.id].mp_status_detail == "cc_rejected"
    assert by_id[newer.id].mp_status == "pending"
    assert by_id[newer.id].mp_payment_id == "ORD-NEW"
    assert pedido_db is not None and pedido_db.estado_codigo == "PENDIENTE"
    assert await _stock(product.id) == 20
    assert len(history) == 1


@pytest.mark.asyncio
async def test_empty_webhook_secret_returns_503_and_never_processes(empty_secret_client):
    client, app = empty_secret_client
    _, _, pedido, _ = await _setup()
    fake = FakeMercadoPagoGateway(
        obtener_result=_result("ORD-PENDING", external_reference=str(pedido.id))
    )
    _override_gateway(app, fake)

    response = await client.post(
        f"{PAGOS_BASE}/webhook",
        params={"data.id": "ORD-PENDING"},
        json=_webhook_payload("ORD-PENDING"),
        headers=_webhook_headers("ORD-PENDING", secret=""),
    )

    assert response.status_code == 503
    assert response.headers["content-type"].startswith("application/problem+json")
    assert fake.obtener_calls == []
    pedido_db, history, pagos = await _db_state(pedido.id)
    assert pedido_db is not None and pedido_db.estado_codigo == "PENDIENTE"
    assert len(history) == 1
    assert pagos[0].mp_status == "pending"


@pytest.mark.asyncio
async def test_webhook_rejects_amount_or_external_reference_mismatch(client, pagos_app):
    _, product, pedido, _ = await _setup()
    # Amount mismatch
    wrong_amount = MercadoPagoOrderResult(
        id="ORD-PENDING",
        status="approved",
        status_detail="accredited",
        external_reference=str(pedido.id),
        monto=Decimal("1.00"),
    )
    fake = FakeMercadoPagoGateway(obtener_result=wrong_amount)
    _override_gateway(pagos_app, fake)

    res1 = await client.post(
        f"{PAGOS_BASE}/webhook",
        params={"data.id": "ORD-PENDING"},
        json=_webhook_payload("ORD-PENDING"),
        headers=_webhook_headers("ORD-PENDING"),
    )
    assert res1.status_code == 200
    pedido_db, history, pagos = await _db_state(pedido.id)
    assert pagos[0].mp_status == "pending"
    assert pedido_db.estado_codigo == "PENDIENTE"
    assert await _stock(product.id) == 20

    # external_reference mismatch
    wrong_ref = MercadoPagoOrderResult(
        id="ORD-PENDING",
        status="approved",
        status_detail="accredited",
        external_reference="999999",
        monto=pedido.total,
    )
    _override_gateway(pagos_app, FakeMercadoPagoGateway(obtener_result=wrong_ref))
    res2 = await client.post(
        f"{PAGOS_BASE}/webhook",
        params={"data.id": "ORD-PENDING"},
        json=_webhook_payload("ORD-PENDING"),
        headers=_webhook_headers("ORD-PENDING"),
    )
    assert res2.status_code == 200
    pedido_db, history, pagos = await _db_state(pedido.id)
    assert pagos[0].mp_status == "pending"
    assert pedido_db.estado_codigo == "PENDIENTE"
    assert len(history) == 1


@pytest.mark.asyncio
async def test_webhook_blocks_approved_downgrade_but_allows_refund(client, pagos_app):
    _, _, pedido, _ = await _setup()
    async with UnitOfWork() as uow:
        pago = await uow.pagos.get_latest_by_pedido(pedido.id)
        await uow.pagos.update(
            pago,
            {"mp_status": "approved", "mp_status_detail": "accredited", "requiere_reembolso": True},
        )

    for bad_status in ("pending", "in_process", "rejected", "cancelled"):
        fake = FakeMercadoPagoGateway(
            obtener_result=_result(
                "ORD-PENDING",
                status=bad_status,
                detail=f"downgrade-{bad_status}",
                external_reference=str(pedido.id),
            )
        )
        _override_gateway(pagos_app, fake)
        resp = await client.post(
            f"{PAGOS_BASE}/webhook",
            params={"data.id": "ORD-PENDING"},
            json=_webhook_payload("ORD-PENDING"),
            headers=_webhook_headers("ORD-PENDING"),
        )
        assert resp.status_code == 200
        _, _, pagos = await _db_state(pedido.id)
        assert pagos[0].mp_status == "approved"

    # Refund IS allowed to transition approved -> cancelled and clears requiere_reembolso.
    refund_result = MercadoPagoOrderResult(
        id="ORD-PENDING",
        status="cancelled",
        status_detail="refunded",
        external_reference=str(pedido.id),
        monto=pedido.total,
        raw_status="refunded",
    )
    _override_gateway(pagos_app, FakeMercadoPagoGateway(obtener_result=refund_result))
    resp = await client.post(
        f"{PAGOS_BASE}/webhook",
        params={"data.id": "ORD-PENDING"},
        json=_webhook_payload("ORD-PENDING"),
        headers=_webhook_headers("ORD-PENDING"),
    )
    assert resp.status_code == 200
    _, _, pagos = await _db_state(pedido.id)
    assert pagos[0].mp_status == "cancelled"
    assert pagos[0].mp_status_detail == "refunded"
    assert pagos[0].requiere_reembolso is False


@pytest.mark.asyncio
async def test_webhook_event_persisted_durably_and_failed_events_can_be_reprocessed(client, pagos_app):
    from app.modules.pagos.gateway import MercadoPagoGatewayError
    from app.modules.pagos.service import reprocesar_webhooks_pendientes

    _, _, pedido, _ = await _setup()

    # First delivery hits gateway error -> event persists as failed.
    failing_fake = FakeMercadoPagoGateway(obtener_error=MercadoPagoGatewayError("mp down"))
    _override_gateway(pagos_app, failing_fake)
    resp = await client.post(
        f"{PAGOS_BASE}/webhook",
        params={"data.id": "ORD-PENDING"},
        json=_webhook_payload("ORD-PENDING"),
        headers=_webhook_headers("ORD-PENDING", request_id="req-fail-1"),
    )
    assert resp.status_code == 200

    async with UnitOfWork() as uow:
        events = await uow.webhook_events.list_by_resource_id("ORD-PENDING")
    assert len(events) == 1
    assert events[0].status == "failed"
    assert events[0].attempts == 1
    assert events[0].x_request_id == "req-fail-1"
    assert "mp down" in (events[0].last_error or "")

    # Reprocessing succeeds once MercadoPago recovers.
    ok_fake = FakeMercadoPagoGateway(
        obtener_result=_result("ORD-PENDING", external_reference=str(pedido.id))
    )
    reprocessed = await reprocesar_webhooks_pendientes(gateway=ok_fake)
    assert reprocessed == 1

    async with UnitOfWork() as uow:
        events = await uow.webhook_events.list_by_resource_id("ORD-PENDING")
    assert events[0].status == "processed"
    assert events[0].attempts == 2
    assert events[0].last_error is None
    assert events[0].processed_at is not None

    pedido_db, _, pagos = await _db_state(pedido.id)
    assert pagos[0].mp_status == "approved"
    assert pedido_db.estado_codigo == "CONFIRMADO"


@pytest.mark.asyncio
async def test_webhook_for_already_confirmed_order_is_idempotent_without_refund_flag(
    client, pagos_app
):
    _, _, pedido, _ = await _setup(estado="CONFIRMADO")
    async with UnitOfWork() as uow:
        pago = await uow.pagos.get_latest_by_pedido(pedido.id)
        await uow.pagos.update(
            pago,
            {"mp_status": "approved", "mp_status_detail": "accredited"},
        )

    fake = FakeMercadoPagoGateway(
        obtener_result=_result(
            "ORD-PENDING",
            status="approved",
            detail="accredited",
            external_reference=str(pedido.id),
        )
    )
    _override_gateway(pagos_app, fake)

    resp = await client.post(
        f"{PAGOS_BASE}/webhook",
        params={"data.id": "ORD-PENDING"},
        json=_webhook_payload("ORD-PENDING"),
        headers=_webhook_headers("ORD-PENDING", request_id="req-confirmed-idem"),
    )

    assert resp.status_code == 200
    pedido_db, _, pagos = await _db_state(pedido.id)
    assert pedido_db is not None and pedido_db.estado_codigo == "CONFIRMADO"
    assert pagos[0].mp_status == "approved"
    assert pagos[0].requiere_reembolso is False
    assert pagos[0].incidencia_motivo is None


@pytest.mark.asyncio
async def test_webhook_approved_on_cancelled_order_marks_refund_incidence(client, pagos_app):
    _, _, pedido, _ = await _setup(estado="CANCELADO")
    fake = FakeMercadoPagoGateway(
        obtener_result=_result(
            "ORD-PENDING",
            status="approved",
            detail="accredited",
            external_reference=str(pedido.id),
        )
    )
    _override_gateway(pagos_app, fake)

    resp = await client.post(
        f"{PAGOS_BASE}/webhook",
        params={"data.id": "ORD-PENDING"},
        json=_webhook_payload("ORD-PENDING"),
        headers=_webhook_headers("ORD-PENDING", request_id="req-cancelled-refund"),
    )

    assert resp.status_code == 200
    pedido_db, _, pagos = await _db_state(pedido.id)
    assert pedido_db is not None and pedido_db.estado_codigo == "CANCELADO"
    assert pagos[0].mp_status == "approved"
    assert pagos[0].requiere_reembolso is True
    assert pagos[0].incidencia_motivo is not None
    assert "CANCELADO" in pagos[0].incidencia_motivo
