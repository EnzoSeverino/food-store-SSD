from __future__ import annotations

from decimal import Decimal

import pytest

import app.modules.pagos.gateway as gateway_module
from app.modules.pagos.gateway import (
    MercadoPagoGatewayError,
    MercadoPagoNotConfiguredError,
    MercadoPagoSdkGateway,
    get_mercadopago_gateway,
    normalize_mp_status,
)


class FakeOrderResource:
    def __init__(self, create_response=None, get_response=None, create_error=None, get_error=None):
        self.create_calls: list[tuple[dict, object]] = []
        self.get_calls: list[str] = []
        self._create_response = create_response
        self._get_response = get_response
        self._create_error = create_error
        self._get_error = get_error

    def create(self, payload, request_options=None):
        self.create_calls.append((payload, request_options))
        if self._create_error is not None:
            raise self._create_error
        return self._create_response

    def get(self, order_id):
        self.get_calls.append(order_id)
        if self._get_error is not None:
            raise self._get_error
        return self._get_response


class FakeSdk:
    def __init__(self, order_resource):
        self.order_resource = order_resource

    def order(self):
        return self.order_resource


def _install_fake_sdk(monkeypatch, order_resource):
    monkeypatch.setattr(gateway_module, "SDK", lambda access_token: FakeSdk(order_resource))


def _create_kwargs(**overrides):
    data = {
        "pedido_id": 15,
        "monto": Decimal("2550.00"),
        "idempotency_key": "key-123",
        "card_token": "card-token-abc",
        "payment_method_id": "master",
        "installments": 1,
        "issuer_id": None,
        "payer_email": "ada@example.com",
    }
    data.update(overrides)
    return data


@pytest.mark.asyncio
async def test_create_order_builds_payload_and_sends_idempotency_header(monkeypatch):
    resource = FakeOrderResource(
        create_response={
            "status": 201,
            "response": {
                "id": "ORD-123",
                "status": "processed",
                "status_detail": "accredited",
                "external_reference": "15",
                "total_amount": "2550.00",
            },
        }
    )
    _install_fake_sdk(monkeypatch, resource)
    gateway = MercadoPagoSdkGateway("TEST-token", notification_url="https://example.com/webhook")

    result = await gateway.crear_orden(**_create_kwargs())

    assert result.id == "ORD-123"
    assert result.status == "approved"
    assert result.status_detail == "accredited"
    assert result.external_reference == "15"
    assert result.monto == Decimal("2550.00")

    payload, request_options = resource.create_calls[0]
    assert payload == {
        "type": "online",
        "processing_mode": "automatic",
        "total_amount": "2550.00",
        "external_reference": "15",
        "payer": {"email": "ada@example.com"},
        "transactions": {
            "payments": [
                {
                    "amount": "2550.00",
                    "payment_method": {
                        "id": "master",
                        "type": "credit_card",
                        "token": "card-token-abc",
                        "installments": 1,
                    },
                }
            ]
        },
    }
    assert "notification_url" not in payload
    assert request_options.get_headers()["x-idempotency-key"] == "key-123"
    assert request_options.get_headers()["Authorization"] == "Bearer TEST-token"


@pytest.mark.asyncio
async def test_create_order_omits_issuer_id_and_notification_url(monkeypatch):
    resource = FakeOrderResource(
        create_response={
            "status": 201,
            "response": {"id": "ORD-1", "status": "action_required", "total_amount": "10.50"},
        }
    )
    _install_fake_sdk(monkeypatch, resource)
    gateway = MercadoPagoSdkGateway("TEST-token", notification_url="https://example.com/webhook")

    await gateway.crear_orden(**_create_kwargs(issuer_id="issuer-9", monto=Decimal("10.5")))

    payload, _ = resource.create_calls[0]
    assert "notification_url" not in payload
    assert payload["processing_mode"] == "automatic"
    assert payload["total_amount"] == "10.50"
    assert "issuer_id" not in payload["transactions"]["payments"][0]["payment_method"]


@pytest.mark.asyncio
async def test_create_order_parses_status_detail_from_transaction(monkeypatch):
    resource = FakeOrderResource(
        create_response={
            "status": 201,
            "response": {
                "id": "ORD-2",
                "status": "failed",
                "external_reference": "15",
                "transactions": {"payments": [{"status_detail": "cc_rejected_bad_filled_security_code"}]},
            },
        }
    )
    _install_fake_sdk(monkeypatch, resource)
    gateway = MercadoPagoSdkGateway("TEST-token")

    result = await gateway.crear_orden(**_create_kwargs())

    assert result.status == "rejected"
    assert result.status_detail == "cc_rejected_bad_filled_security_code"
    assert result.monto is None


@pytest.mark.asyncio
async def test_create_order_wraps_sdk_and_error_responses(monkeypatch):
    resource = FakeOrderResource(create_error=RuntimeError("network down"))
    _install_fake_sdk(monkeypatch, resource)
    gateway = MercadoPagoSdkGateway("TEST-token")

    with pytest.raises(MercadoPagoGatewayError):
        await gateway.crear_orden(**_create_kwargs())


@pytest.mark.asyncio
async def test_create_order_parses_402_rejected_order_from_data_envelope(monkeypatch):
    resource = FakeOrderResource(
        create_response={
            "status": 402,
            "response": {
                "errors": [{"code": "failed", "message": "The following transactions failed"}],
                "data": {
                    "id": "ORDTST-1",
                    "status": "failed",
                    "status_detail": "failed",
                    "external_reference": "15",
                    "total_amount": "2550.00",
                    "transactions": {
                        "payments": [
                            {
                                "status": "failed",
                                "status_detail": "cc_rejected_other_reason",
                            }
                        ]
                    },
                },
            },
        }
    )
    _install_fake_sdk(monkeypatch, resource)
    gateway = MercadoPagoSdkGateway("TEST-token")

    result = await gateway.crear_orden(**_create_kwargs())

    assert result.id == "ORDTST-1"
    assert result.status == "rejected"
    assert result.status_detail == "cc_rejected_other_reason"
    assert result.external_reference == "15"
    assert result.monto == Decimal("2550.00")


@pytest.mark.asyncio
async def test_create_order_rejects_402_without_data_object(monkeypatch):
    resource = FakeOrderResource(
        create_response={"status": 402, "response": {"errors": [{"code": "failed"}]}}
    )
    _install_fake_sdk(monkeypatch, resource)
    gateway = MercadoPagoSdkGateway("TEST-token")

    with pytest.raises(MercadoPagoGatewayError):
        await gateway.crear_orden(**_create_kwargs())


@pytest.mark.asyncio
@pytest.mark.parametrize("status_code", [400, 401, 409, 500])
async def test_create_order_rejects_non_success_status(monkeypatch, status_code):
    resource = FakeOrderResource(create_response={"status": status_code, "response": {"message": "nope"}})
    _install_fake_sdk(monkeypatch, resource)
    gateway = MercadoPagoSdkGateway("TEST-token")

    with pytest.raises(MercadoPagoGatewayError):
        await gateway.crear_orden(**_create_kwargs())


@pytest.mark.asyncio
async def test_create_order_rejects_missing_id_or_malformed_body(monkeypatch):
    resource = FakeOrderResource(create_response={"status": 201, "response": None})
    _install_fake_sdk(monkeypatch, resource)
    gateway = MercadoPagoSdkGateway("TEST-token")

    with pytest.raises(MercadoPagoGatewayError):
        await gateway.crear_orden(**_create_kwargs())

    resource = FakeOrderResource(create_response={"status": 201, "response": {"status": "processed"}})
    _install_fake_sdk(monkeypatch, resource)
    gateway = MercadoPagoSdkGateway("TEST-token")
    with pytest.raises(MercadoPagoGatewayError):
        await gateway.crear_orden(**_create_kwargs())


@pytest.mark.asyncio
async def test_get_order_returns_result_and_none_for_404(monkeypatch):
    resource = FakeOrderResource(
        get_response={
            "status": 200,
            "response": {
                "id": "ORD-9",
                "status": "canceled",
                "status_detail": "by_collector",
                "external_reference": "15",
                "total_amount": "99.90",
            },
        }
    )
    _install_fake_sdk(monkeypatch, resource)
    gateway = MercadoPagoSdkGateway("TEST-token")

    result = await gateway.obtener_orden("ORD-9")

    assert result is not None
    assert result.id == "ORD-9"
    assert result.status == "cancelled"
    assert result.status_detail == "by_collector"
    assert result.monto == Decimal("99.90")

    resource_not_found = FakeOrderResource(
        get_response={"status": 404, "response": {"message": "not found"}}
    )
    _install_fake_sdk(monkeypatch, resource_not_found)
    gateway = MercadoPagoSdkGateway("TEST-token")
    assert await gateway.obtener_orden("missing") is None


@pytest.mark.asyncio
async def test_get_order_wraps_errors(monkeypatch):
    resource = FakeOrderResource(get_error=RuntimeError("boom"))
    _install_fake_sdk(monkeypatch, resource)
    gateway = MercadoPagoSdkGateway("TEST-token")

    with pytest.raises(MercadoPagoGatewayError):
        await gateway.obtener_orden("ORD-9")

    resource = FakeOrderResource(get_response={"status": 500, "response": {}})
    _install_fake_sdk(monkeypatch, resource)
    gateway = MercadoPagoSdkGateway("TEST-token")
    with pytest.raises(MercadoPagoGatewayError):
        await gateway.obtener_orden("ORD-9")


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("processed", "approved"),
        ("approved", "approved"),
        ("failed", "rejected"),
        ("rejected", "rejected"),
        ("canceled", "cancelled"),
        ("cancelled", "cancelled"),
        ("expired", "cancelled"),
        ("refunded", "cancelled"),
        ("charged_back", "cancelled"),
        ("pending", "pending"),
        ("action_required", "in_process"),
        ("in_process", "in_process"),
        ("PROCESSED", "approved"),
    ],
)
def test_normalize_mp_status(raw, expected):
    assert normalize_mp_status(raw) == expected


@pytest.mark.parametrize("raw", ["something_else", "", "   ", None])
def test_normalize_mp_status_rejects_unknown_or_empty(raw):
    with pytest.raises(MercadoPagoGatewayError):
        normalize_mp_status(raw)


@pytest.mark.asyncio
@pytest.mark.parametrize("payment_type_id", ["debit_card", "prepaid_card"])
async def test_create_order_sends_payment_type_id(monkeypatch, payment_type_id):
    resource = FakeOrderResource(
        create_response={
            "status": 201,
            "response": {"id": "ORD-DEBIT", "status": "approved", "total_amount": "100.00"},
        }
    )
    _install_fake_sdk(monkeypatch, resource)
    gateway = MercadoPagoSdkGateway("TEST-token")

    await gateway.crear_orden(**_create_kwargs(payment_type_id=payment_type_id))

    payload, _ = resource.create_calls[0]
    assert payload["transactions"]["payments"][0]["payment_method"]["type"] == payment_type_id


@pytest.mark.asyncio
@pytest.mark.parametrize("raw_status", ["refunded", "charged_back"])
async def test_get_order_preserves_refund_and_chargeback_reason(monkeypatch, raw_status):
    resource = FakeOrderResource(
        get_response={
            "status": 200,
            "response": {
                "id": "ORD-REF",
                "status": raw_status,
                "external_reference": "15",
                "total_amount": "2550.00",
            },
        }
    )
    _install_fake_sdk(monkeypatch, resource)
    gateway = MercadoPagoSdkGateway("TEST-token")

    result = await gateway.obtener_orden("ORD-REF")

    assert result is not None
    assert result.status == "cancelled"
    assert result.raw_status == raw_status
    assert result.status_detail == raw_status


@pytest.mark.asyncio
@pytest.mark.parametrize("exc", [TimeoutError("timed out"), ConnectionError("reset")])
async def test_create_order_raises_timeout_error_for_uncertain_transport_failures(monkeypatch, exc):
    from app.modules.pagos.gateway import MercadoPagoTimeoutError

    resource = FakeOrderResource(create_error=exc)
    _install_fake_sdk(monkeypatch, resource)
    gateway = MercadoPagoSdkGateway("TEST-token")

    with pytest.raises(MercadoPagoTimeoutError):
        await gateway.crear_orden(**_create_kwargs())


def test_get_mercadopago_gateway_raises_when_unconfigured(monkeypatch):
    class FakeSettings:
        MP_ACCESS_TOKEN = "   "
        MP_NOTIFICATION_URL = ""

    monkeypatch.setattr(gateway_module, "get_settings", lambda: FakeSettings())

    with pytest.raises(MercadoPagoNotConfiguredError):
        get_mercadopago_gateway()


def test_get_mercadopago_gateway_builds_sdk_gateway(monkeypatch):
    class FakeSettings:
        MP_ACCESS_TOKEN = "TEST-token"
        MP_NOTIFICATION_URL = "https://example.com/webhook"

    captured = {}

    def fake_sdk(access_token):
        captured["access_token"] = access_token
        return FakeSdk(FakeOrderResource())

    monkeypatch.setattr(gateway_module, "get_settings", lambda: FakeSettings())
    monkeypatch.setattr(gateway_module, "SDK", fake_sdk)

    gateway = get_mercadopago_gateway()

    assert isinstance(gateway, MercadoPagoSdkGateway)
    assert captured["access_token"] == "TEST-token"
    assert gateway._notification_url == "https://example.com/webhook"


@pytest.mark.parametrize(
    ("raw_url", "expected"),
    [
        ("https://example.com/webhook", "https://example.com/webhook?source_news=webhooks"),
        (
            "https://example.com/webhook?foo=bar",
            "https://example.com/webhook?foo=bar&source_news=webhooks",
        ),
        (
            "https://example.com/webhook?source_news=ipn",
            "https://example.com/webhook?source_news=ipn",
        ),
        (
            "https://example.com/webhook?SOURCE_NEWS=webhooks&x=1",
            "https://example.com/webhook?SOURCE_NEWS=webhooks&x=1",
        ),
    ],
)
def test_preference_payload_appends_source_news_webhooks_safely(raw_url, expected):
    gateway = MercadoPagoSdkGateway("TEST-token", notification_url=raw_url)
    payload = gateway._build_preference_payload(
        pedido_id=15,
        items=[{"nombre_snapshot": "Pizza", "cantidad": 1, "precio_snapshot": Decimal("100.00")}],
        costo_envio=Decimal("0.00"),
        payer_email="ada@example.com",
        back_url="http://localhost:5173/pagar/15/resultado",
    )
    assert payload["notification_url"] == expected


def test_preference_payload_omits_notification_url_when_not_configured():
    gateway = MercadoPagoSdkGateway("TEST-token", notification_url=None)
    payload = gateway._build_preference_payload(
        pedido_id=15,
        items=[{"nombre_snapshot": "Pizza", "cantidad": 1, "precio_snapshot": Decimal("100.00")}],
        costo_envio=Decimal("0.00"),
        payer_email="ada@example.com",
        back_url="http://localhost:5173/pagar/15/resultado",
    )
    assert "notification_url" not in payload


class _FakePaymentResource:
    def __init__(self, search_response=None, search_error=None):
        self.search_calls: list[dict] = []
        self._search_response = search_response
        self._search_error = search_error

    def search(self, filters):
        self.search_calls.append(filters)
        if self._search_error is not None:
            raise self._search_error
        return self._search_response


class _FakePaymentSdk:
    def __init__(self, payment_resource):
        self._payment_resource = payment_resource

    def payment(self):
        return self._payment_resource


@pytest.mark.asyncio
async def test_search_latest_payment_prioritizes_approved_and_orders_desc(monkeypatch):
    payment_resource = _FakePaymentResource(
        search_response={
            "status": 200,
            "response": {
                "results": [
                    {
                        "id": 222,
                        "status": "rejected",
                        "status_detail": "cc_rejected_other_reason",
                        "external_reference": "36",
                        "transaction_amount": 5500,
                    },
                    {
                        "id": 111,
                        "status": "approved",
                        "status_detail": "accredited",
                        "external_reference": "36",
                        "transaction_amount": 5500,
                    },
                ]
            },
        }
    )
    monkeypatch.setattr(gateway_module, "SDK", lambda _token: _FakePaymentSdk(payment_resource))
    gateway = MercadoPagoSdkGateway("TEST-token")

    result = await gateway.buscar_ultimo_pago_por_referencia("36")

    assert payment_resource.search_calls == [
        {"external_reference": "36", "sort": "date_created", "criteria": "desc"}
    ]
    assert result is not None
    assert result.id == "111"
    assert result.status == "approved"
    assert result.monto == Decimal("5500")


@pytest.mark.asyncio
async def test_search_latest_payment_returns_most_recent_when_none_approved_or_none_when_empty(
    monkeypatch,
):
    payment_resource = _FakePaymentResource(
        search_response={
            "status": 200,
            "response": {
                "results": [
                    {
                        "id": 333,
                        "status": "in_process",
                        "status_detail": "pending_review_manual",
                        "external_reference": "36",
                        "transaction_amount": 5500,
                    },
                    {
                        "id": 222,
                        "status": "rejected",
                        "status_detail": "cc_rejected_other_reason",
                        "external_reference": "36",
                        "transaction_amount": 5500,
                    },
                ]
            },
        }
    )
    monkeypatch.setattr(gateway_module, "SDK", lambda _token: _FakePaymentSdk(payment_resource))
    gateway = MercadoPagoSdkGateway("TEST-token")

    result = await gateway.buscar_ultimo_pago_por_referencia("36")
    assert result is not None
    assert result.id == "333"
    assert result.status == "in_process"

    empty_resource = _FakePaymentResource(search_response={"status": 200, "response": {"results": []}})
    monkeypatch.setattr(gateway_module, "SDK", lambda _token: _FakePaymentSdk(empty_resource))
    gateway = MercadoPagoSdkGateway("TEST-token")
    assert await gateway.buscar_ultimo_pago_por_referencia("999") is None


@pytest.mark.asyncio
async def test_search_latest_payment_wraps_errors_and_timeouts(monkeypatch):
    from app.modules.pagos.gateway import MercadoPagoTimeoutError

    err_resource = _FakePaymentResource(search_response={"status": 500, "response": {}})
    monkeypatch.setattr(gateway_module, "SDK", lambda _token: _FakePaymentSdk(err_resource))
    gateway = MercadoPagoSdkGateway("TEST-token")
    with pytest.raises(MercadoPagoGatewayError):
        await gateway.buscar_ultimo_pago_por_referencia("36")

    timeout_resource = _FakePaymentResource(search_error=TimeoutError("boom"))
    monkeypatch.setattr(gateway_module, "SDK", lambda _token: _FakePaymentSdk(timeout_resource))
    gateway = MercadoPagoSdkGateway("TEST-token")
    with pytest.raises(MercadoPagoTimeoutError):
        await gateway.buscar_ultimo_pago_por_referencia("36")
