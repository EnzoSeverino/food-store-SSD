from __future__ import annotations

import asyncio
import logging
import sys
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from mercadopago import SDK
from mercadopago.config import RequestOptions

from app.modules.pagos.gateway.protocol import (
    _TIMEOUT_EXCEPTIONS,
    _UNCERTAIN_HTTP_STATUSES,
    MercadoPagoGatewayError,
    MercadoPagoOrderResult,
    MercadoPagoPreferenceResult,
    MercadoPagoTimeoutError,
    _extract_status_detail,
    _format_amount,
    _parse_amount,
    _preserve_refund_detail,
    _with_source_news_webhooks,
    normalize_mp_status,
)

logger = logging.getLogger(__name__)


def _resolve_sdk_class() -> Any:
    gateway_pkg = sys.modules.get("app.modules.pagos.gateway")
    return getattr(gateway_pkg, "SDK", SDK)


class MercadoPagoSdkGateway:
    def __init__(
        self,
        access_token: str,
        notification_url: str | None = None,
        *,
        sdk: Any | None = None,
    ):
        self._access_token = access_token
        self._notification_url = notification_url
        self._sdk = sdk if sdk is not None else _resolve_sdk_class()(access_token)

    def _build_order_payload(
        self,
        *,
        pedido_id: int,
        monto: Decimal,
        card_token: str,
        payment_method_id: str,
        installments: int,
        issuer_id: str | None,
        payer_email: str,
        payment_type_id: str = "credit_card",
    ) -> dict[str, Any]:
        amount = _format_amount(monto)
        del issuer_id  # Orders API v1 rejects issuer_id inside payment_method.
        payment_method: dict[str, Any] = {
            "id": payment_method_id,
            "type": payment_type_id,
            "token": card_token,
            "installments": installments,
        }
        return {
            "type": "online",
            "processing_mode": "automatic",
            "total_amount": amount,
            "external_reference": str(pedido_id),
            "payer": {"email": payer_email},
            "transactions": {
                "payments": [
                    {
                        "amount": amount,
                        "payment_method": payment_method,
                    }
                ]
            },
        }

    def _parse_order(self, raw: Any, *, not_found_as_none: bool = False) -> MercadoPagoOrderResult | None:
        if not isinstance(raw, dict):
            raise MercadoPagoGatewayError("Unexpected MercadoPago response shape.")
        status_code = raw.get("status")
        body = raw.get("response")
        if not_found_as_none and status_code == 404:
            return None
        if status_code is not None:
            code_int = int(status_code)
            if code_int == 402 and isinstance(body, dict) and isinstance(body.get("data"), dict):
                body = body["data"]
            elif code_int in _UNCERTAIN_HTTP_STATUSES:
                logger.warning("MercadoPago Orders API timeout status=%s", code_int)
                raise MercadoPagoTimeoutError(f"MercadoPago timed out with status {code_int}.")
            elif not (200 <= code_int < 300):
                errors = body.get("errors") if isinstance(body, dict) else body
                logger.warning("MercadoPago Orders API error status=%s errors=%s", code_int, errors)
                raise MercadoPagoGatewayError(f"MercadoPago responded with status {code_int}.")
        if not isinstance(body, dict):
            raise MercadoPagoGatewayError("MercadoPago response body is not an object.")
        order_id = body.get("id")
        if not order_id:
            raise MercadoPagoGatewayError("MercadoPago response is missing the order id.")
        raw_status_value = body.get("status")
        canonical_status = normalize_mp_status(raw_status_value)
        raw_status_clean = str(raw_status_value).strip().lower()
        detail = _preserve_refund_detail(raw_status_clean, _extract_status_detail(body))
        return MercadoPagoOrderResult(
            id=str(order_id),
            status=canonical_status,
            status_detail=detail,
            external_reference=(
                str(body["external_reference"]) if body.get("external_reference") is not None else None
            ),
            monto=_parse_amount(body.get("total_amount")),
            raw_status=raw_status_clean,
        )

    def _crear_orden_sync(
        self,
        payload: dict[str, Any],
        idempotency_key: str,
    ) -> MercadoPagoOrderResult:
        request_options = RequestOptions(
            access_token=self._access_token,
            custom_headers={"x-idempotency-key": idempotency_key},
        )
        raw = self._sdk.order().create(payload, request_options)
        result = self._parse_order(raw)
        assert result is not None
        return result

    def _obtener_orden_sync(self, order_id: str) -> MercadoPagoOrderResult | None:
        raw = self._sdk.order().get(order_id)
        return self._parse_order(raw, not_found_as_none=True)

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
        payload = self._build_order_payload(
            pedido_id=pedido_id,
            monto=monto,
            card_token=card_token,
            payment_method_id=payment_method_id,
            installments=installments,
            issuer_id=issuer_id,
            payer_email=payer_email,
            payment_type_id=payment_type_id,
        )
        try:
            return await asyncio.to_thread(self._crear_orden_sync, payload, idempotency_key)
        except MercadoPagoGatewayError:
            raise
        except _TIMEOUT_EXCEPTIONS as exc:
            raise MercadoPagoTimeoutError("Timed out while creating the MercadoPago order.") from exc
        except Exception as exc:
            raise MercadoPagoGatewayError("Could not create the MercadoPago order.") from exc

    async def obtener_orden(self, order_id: str) -> MercadoPagoOrderResult | None:
        try:
            return await asyncio.to_thread(self._obtener_orden_sync, order_id)
        except MercadoPagoGatewayError:
            raise
        except _TIMEOUT_EXCEPTIONS as exc:
            raise MercadoPagoTimeoutError("Timed out while retrieving the MercadoPago order.") from exc
        except Exception as exc:
            raise MercadoPagoGatewayError("Could not retrieve the MercadoPago order.") from exc

    def _build_preference_payload(
        self,
        *,
        pedido_id: int,
        items: list[dict[str, Any]],
        costo_envio: Decimal,
        payer_email: str,
        back_url: str,
    ) -> dict[str, Any]:
        mp_items: list[dict[str, Any]] = [
            {
                "title": str(item["nombre_snapshot"])[:256],
                "quantity": int(item["cantidad"]),
                "unit_price": float(
                    Decimal(item["precio_snapshot"]).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
                ),
                "currency_id": "ARS",
            }
            for item in items
        ]
        shipping = Decimal(costo_envio).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        if shipping > 0:
            mp_items.append(
                {
                    "title": "Costo de envío",
                    "quantity": 1,
                    "unit_price": float(shipping),
                    "currency_id": "ARS",
                }
            )
        payload: dict[str, Any] = {
            "items": mp_items,
            "external_reference": str(pedido_id),
            "back_urls": {
                "success": back_url,
                "failure": back_url,
                "pending": back_url,
            },
        }
        if back_url.startswith("https://"):
            payload["auto_return"] = "approved"
        if payer_email:
            payload["payer"] = {"email": payer_email}
        if self._notification_url:
            payload["notification_url"] = _with_source_news_webhooks(self._notification_url)
        return payload

    def _parse_preference(self, raw: Any) -> MercadoPagoPreferenceResult:
        if not isinstance(raw, dict):
            raise MercadoPagoGatewayError("Unexpected MercadoPago preference response shape.")
        status_code = raw.get("status")
        body = raw.get("response")
        if status_code is not None:
            code_int = int(status_code)
            if code_int in _UNCERTAIN_HTTP_STATUSES:
                logger.warning("MercadoPago Preferences API timeout status=%s", code_int)
                raise MercadoPagoTimeoutError(f"MercadoPago timed out with status {code_int}.")
            if not (200 <= code_int < 300):
                logger.warning("MercadoPago Preferences API error status=%s body=%s", code_int, body)
                raise MercadoPagoGatewayError(f"MercadoPago responded with status {code_int}.")
        if not isinstance(body, dict):
            raise MercadoPagoGatewayError("MercadoPago preference body is not an object.")
        pref_id = body.get("id")
        init_point = body.get("init_point")
        if not pref_id or not init_point:
            raise MercadoPagoGatewayError("MercadoPago preference response is missing id or init_point.")
        sandbox_init = body.get("sandbox_init_point")
        return MercadoPagoPreferenceResult(
            id=str(pref_id),
            init_point=str(init_point),
            sandbox_init_point=str(sandbox_init) if sandbox_init else None,
        )

    def _crear_preferencia_sync(self, payload: dict[str, Any]) -> MercadoPagoPreferenceResult:
        raw = self._sdk.preference().create(payload)
        return self._parse_preference(raw)

    async def crear_preferencia(
        self,
        *,
        pedido_id: int,
        items: list[dict[str, Any]],
        costo_envio: Decimal,
        payer_email: str,
        back_url: str,
    ) -> MercadoPagoPreferenceResult:
        payload = self._build_preference_payload(
            pedido_id=pedido_id,
            items=items,
            costo_envio=costo_envio,
            payer_email=payer_email,
            back_url=back_url,
        )
        try:
            return await asyncio.to_thread(self._crear_preferencia_sync, payload)
        except MercadoPagoGatewayError:
            raise
        except _TIMEOUT_EXCEPTIONS as exc:
            raise MercadoPagoTimeoutError("Timed out while creating the MercadoPago preference.") from exc
        except Exception as exc:
            raise MercadoPagoGatewayError("Could not create the MercadoPago preference.") from exc

    def _parse_payment_body(self, body: dict[str, Any]) -> MercadoPagoOrderResult:
        payment_id = body.get("id")
        if payment_id is None:
            raise MercadoPagoGatewayError("MercadoPago payment response is missing id.")
        raw_status_value = body.get("status")
        canonical_status = normalize_mp_status(raw_status_value)
        raw_status_clean = str(raw_status_value).strip().lower()
        detail_raw = body.get("status_detail")
        detail = _preserve_refund_detail(
            raw_status_clean,
            str(detail_raw) if detail_raw else None,
        )
        return MercadoPagoOrderResult(
            id=str(payment_id),
            status=canonical_status,
            status_detail=detail,
            external_reference=(
                str(body["external_reference"]) if body.get("external_reference") is not None else None
            ),
            monto=_parse_amount(body.get("transaction_amount")),
            raw_status=raw_status_clean,
        )

    def _parse_payment(self, raw: Any, *, not_found_as_none: bool = False) -> MercadoPagoOrderResult | None:
        if not isinstance(raw, dict):
            raise MercadoPagoGatewayError("Unexpected MercadoPago payment response shape.")
        status_code = raw.get("status")
        body = raw.get("response")
        if not_found_as_none and status_code == 404:
            return None
        if status_code is not None:
            code_int = int(status_code)
            if code_int in _UNCERTAIN_HTTP_STATUSES:
                logger.warning("MercadoPago Payments API timeout status=%s", code_int)
                raise MercadoPagoTimeoutError(f"MercadoPago timed out with status {code_int}.")
            if not (200 <= code_int < 300):
                logger.warning("MercadoPago Payments API error status=%s body=%s", code_int, body)
                raise MercadoPagoGatewayError(f"MercadoPago responded with status {code_int}.")
        if not isinstance(body, dict):
            raise MercadoPagoGatewayError("MercadoPago payment body is not an object.")
        return self._parse_payment_body(body)

    def _obtener_pago_sync(self, payment_id: str) -> MercadoPagoOrderResult | None:
        raw = self._sdk.payment().get(payment_id)
        return self._parse_payment(raw, not_found_as_none=True)

    async def obtener_pago(self, payment_id: str) -> MercadoPagoOrderResult | None:
        try:
            return await asyncio.to_thread(self._obtener_pago_sync, payment_id)
        except MercadoPagoGatewayError:
            raise
        except _TIMEOUT_EXCEPTIONS as exc:
            raise MercadoPagoTimeoutError("Timed out while retrieving the MercadoPago payment.") from exc
        except Exception as exc:
            raise MercadoPagoGatewayError("Could not retrieve the MercadoPago payment.") from exc

    def _buscar_ultimo_pago_por_referencia_sync(
        self, external_reference: str
    ) -> MercadoPagoOrderResult | None:
        raw = self._sdk.payment().search(
            {
                "external_reference": external_reference,
                "sort": "date_created",
                "criteria": "desc",
            }
        )
        if not isinstance(raw, dict):
            raise MercadoPagoGatewayError("Unexpected MercadoPago payment search response shape.")
        status_code = raw.get("status")
        body = raw.get("response")
        if status_code is not None:
            code_int = int(status_code)
            if code_int in _UNCERTAIN_HTTP_STATUSES:
                logger.warning("MercadoPago Payments Search timeout status=%s", code_int)
                raise MercadoPagoTimeoutError(f"MercadoPago timed out with status {code_int}.")
            if not (200 <= code_int < 300):
                logger.warning("MercadoPago Payments Search error status=%s body=%s", code_int, body)
                raise MercadoPagoGatewayError(f"MercadoPago responded with status {code_int}.")
        if not isinstance(body, dict):
            raise MercadoPagoGatewayError("MercadoPago payment search body is not an object.")
        results = body.get("results")
        if not isinstance(results, list) or not results:
            return None
        parsed_results: list[MercadoPagoOrderResult] = []
        for item in results:
            if not isinstance(item, dict) or item.get("id") is None:
                continue
            try:
                parsed_results.append(self._parse_payment_body(item))
            except MercadoPagoGatewayError:
                continue
        if not parsed_results:
            return None
        for parsed in parsed_results:
            if parsed.status == "approved":
                return parsed
        return parsed_results[0]

    async def buscar_ultimo_pago_por_referencia(
        self, external_reference: str
    ) -> MercadoPagoOrderResult | None:
        try:
            return await asyncio.to_thread(
                self._buscar_ultimo_pago_por_referencia_sync, external_reference
            )
        except MercadoPagoGatewayError:
            raise
        except _TIMEOUT_EXCEPTIONS as exc:
            raise MercadoPagoTimeoutError("Timed out while searching MercadoPago payments.") from exc
        except Exception as exc:
            raise MercadoPagoGatewayError("Could not search MercadoPago payments.") from exc
