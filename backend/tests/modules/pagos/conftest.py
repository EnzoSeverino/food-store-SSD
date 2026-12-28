from __future__ import annotations

import asyncio
from decimal import Decimal
from typing import Any

import pytest
from httpx import ASGITransport, AsyncClient

from app.core.config import get_settings
from app.core.rate_limit import limiter
from app.main import create_app
from app.modules.pagos.gateway import MercadoPagoOrderResult, MercadoPagoPreferenceResult

TEST_WEBHOOK_SECRET = "test-webhook-secret"
PAGOS_BASE = "/api/v1/pagos"


class FakeMercadoPagoGateway:
    def __init__(
        self,
        *,
        status: str = "approved",
        status_detail: str | None = "accredited",
        error: Exception | None = None,
        order_id: str | None = None,
        obtener_result: MercadoPagoOrderResult | None = None,
        obtener_error: Exception | None = None,
        obtener_callback=None,
        obtener_pago_result: MercadoPagoOrderResult | None = None,
        search_pago_result: MercadoPagoOrderResult | None = None,
        search_pago_error: Exception | None = None,
        crear_delay: float = 0,
    ):
        self.status = status
        self.status_detail = status_detail
        self.error = error
        self.order_id = order_id
        self.obtener_result = obtener_result
        self.obtener_error = obtener_error
        self.obtener_callback = obtener_callback
        self.obtener_pago_result = obtener_pago_result
        self.search_pago_result = search_pago_result
        self.search_pago_error = search_pago_error
        self.crear_delay = crear_delay
        self.crear_calls: list[dict[str, Any]] = []
        self.obtener_calls: list[str] = []
        self.preferencia_calls: list[dict[str, Any]] = []
        self.obtener_pago_calls: list[str] = []
        self.search_pago_calls: list[str] = []

    async def crear_orden(
        self,
        *,
        pedido_id: int,
        monto: Decimal,
        idempotency_key: str,
        card_token: str,
        payment_method_id: str,
        installments: int,
        issuer_id: str | None,
        payer_email: str,
        payment_type_id: str = "credit_card",
    ) -> MercadoPagoOrderResult:
        self.crear_calls.append(
            {
                "pedido_id": pedido_id,
                "monto": monto,
                "idempotency_key": idempotency_key,
                "card_token": card_token,
                "payment_method_id": payment_method_id,
                "payment_type_id": payment_type_id,
                "installments": installments,
                "issuer_id": issuer_id,
                "payer_email": payer_email,
            }
        )
        if self.error is not None:
            raise self.error
        if self.crear_delay:
            await asyncio.sleep(self.crear_delay)
        if callable(self.status):
            status = self.status(len(self.crear_calls))
        else:
            status = self.status
        if callable(self.status_detail):
            detail = self.status_detail(len(self.crear_calls))
        else:
            detail = self.status_detail
        order_id = self.order_id or f"ORD-{len(self.crear_calls)}"
        if callable(self.order_id):
            order_id = self.order_id(len(self.crear_calls))
        return MercadoPagoOrderResult(
            id=order_id,
            status=status,
            status_detail=detail,
            external_reference=str(pedido_id),
            monto=monto,
        )

    async def obtener_orden(self, order_id: str) -> MercadoPagoOrderResult | None:
        self.obtener_calls.append(order_id)
        if self.obtener_error is not None:
            raise self.obtener_error
        if self.obtener_callback is not None:
            result = self.obtener_callback(order_id)
            if isinstance(result, MercadoPagoOrderResult) and result.id != order_id:
                from dataclasses import replace

                result = replace(result, id=order_id)
            return result
        if self.obtener_result is not None:
            result = self.obtener_result
            if result.id != order_id:
                from dataclasses import replace

                result = replace(result, id=order_id)
            return result
        return None

    async def crear_preferencia(
        self,
        *,
        pedido_id: int,
        items: list[dict[str, Any]],
        costo_envio: Decimal,
        payer_email: str,
        back_url: str,
    ) -> MercadoPagoPreferenceResult:
        self.preferencia_calls.append(
            {
                "pedido_id": pedido_id,
                "items": items,
                "costo_envio": costo_envio,
                "payer_email": payer_email,
                "back_url": back_url,
            }
        )
        if self.error is not None:
            raise self.error
        pref_id = f"PREF-{len(self.preferencia_calls)}"
        return MercadoPagoPreferenceResult(
            id=pref_id,
            init_point=f"https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id={pref_id}",
            sandbox_init_point=f"https://sandbox.mercadopago.com.ar/checkout/v1/redirect?pref_id={pref_id}",
        )

    async def obtener_pago(self, payment_id: str) -> MercadoPagoOrderResult | None:
        self.obtener_pago_calls.append(payment_id)
        if self.obtener_error is not None:
            raise self.obtener_error
        if self.obtener_pago_result is not None:
            result = self.obtener_pago_result
            if result.id != payment_id:
                from dataclasses import replace

                result = replace(result, id=payment_id)
            return result
        return None

    async def buscar_ultimo_pago_por_referencia(
        self, external_reference: str
    ) -> MercadoPagoOrderResult | None:
        self.search_pago_calls.append(external_reference)
        if self.search_pago_error is not None:
            raise self.search_pago_error
        if self.obtener_error is not None:
            raise self.obtener_error
        return self.search_pago_result


@pytest.fixture
def pagos_app(monkeypatch, settings):
    monkeypatch.setenv("DATABASE_URL", settings.TEST_DATABASE_URL)
    monkeypatch.setenv("SECRET_KEY", settings.SECRET_KEY)
    monkeypatch.setenv("CORS_ORIGINS", "http://localhost:5173")
    monkeypatch.setenv("ACCESS_TOKEN_EXPIRE_MINUTES", "30")
    monkeypatch.setenv("REFRESH_TOKEN_EXPIRE_DAYS", "7")
    monkeypatch.setenv("MP_ACCESS_TOKEN", "")
    monkeypatch.setenv("MP_WEBHOOK_SECRET", TEST_WEBHOOK_SECRET)
    monkeypatch.setenv("MP_NOTIFICATION_URL", "")
    get_settings.cache_clear()
    limiter.reset()
    try:
        yield create_app()
    finally:
        limiter.reset()


@pytest.fixture
async def client(pagos_app, clean_tables):
    transport = ASGITransport(app=pagos_app, raise_app_exceptions=False, client=("127.0.0.1", 12345))
    async with AsyncClient(transport=transport, base_url="http://test") as api_client:
        yield api_client


@pytest.fixture
async def empty_secret_client(monkeypatch, settings, clean_tables):
    monkeypatch.setenv("DATABASE_URL", settings.TEST_DATABASE_URL)
    monkeypatch.setenv("SECRET_KEY", settings.SECRET_KEY)
    monkeypatch.setenv("CORS_ORIGINS", "http://localhost:5173")
    monkeypatch.setenv("ACCESS_TOKEN_EXPIRE_MINUTES", "30")
    monkeypatch.setenv("REFRESH_TOKEN_EXPIRE_DAYS", "7")
    monkeypatch.setenv("MP_ACCESS_TOKEN", "")
    monkeypatch.setenv("MP_WEBHOOK_SECRET", "")
    monkeypatch.setenv("MP_NOTIFICATION_URL", "")
    get_settings.cache_clear()
    limiter.reset()
    app = create_app()
    transport = ASGITransport(app=app, raise_app_exceptions=False, client=("127.0.0.1", 12345))
    try:
        async with AsyncClient(transport=transport, base_url="http://test") as api_client:
            yield api_client, app
    finally:
        limiter.reset()
        get_settings.cache_clear()
