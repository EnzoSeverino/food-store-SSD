from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from pydantic import ValidationError

from app.modules.pagos.schemas import CrearPagoRequest, PagoRead
from app.shared.handlers import register_exception_handlers


def _valid_payload():
    return {
        "pedido_id": 15,
        "card_token": "card-token-abc",
        "payment_method_id": "master",
    }


def test_valid_payload_applies_defaults():
    request = CrearPagoRequest(**_valid_payload())

    assert request.pedido_id == 15
    assert request.card_token == "card-token-abc"
    assert request.payment_method_id == "master"
    assert request.installments == 1
    assert request.issuer_id is None


def test_valid_payload_with_optional_fields():
    request = CrearPagoRequest(
        **_valid_payload(), installments=12, issuer_id="issuer-9"
    )

    assert request.installments == 12
    assert request.issuer_id == "issuer-9"


@pytest.mark.parametrize("missing", ["pedido_id", "card_token", "payment_method_id"])
def test_missing_required_fields_fail(missing):
    payload = _valid_payload()
    payload.pop(missing)

    with pytest.raises(ValidationError):
        CrearPagoRequest(**payload)


@pytest.mark.parametrize(
    "extra",
    [
        {"card_number": "4111111111111111"},
        {"cvv": "123"},
        {"expiration": "12/2030"},
        {"idempotency_key": "client-chosen"},
        {"unknown": True},
    ],
)
def test_unknown_and_raw_card_fields_are_forbidden(extra):
    with pytest.raises(ValidationError):
        CrearPagoRequest(**_valid_payload(), **extra)


@pytest.mark.parametrize("installments", [0, -1, 37])
def test_installments_out_of_bounds_fail(installments):
    with pytest.raises(ValidationError):
        CrearPagoRequest(**_valid_payload(), installments=installments)


def test_installments_boundaries_are_accepted():
    assert CrearPagoRequest(**_valid_payload(), installments=1).installments == 1
    assert CrearPagoRequest(**_valid_payload(), installments=36).installments == 36


def test_empty_strings_and_non_positive_order_id_fail():
    with pytest.raises(ValidationError):
        CrearPagoRequest(**{**_valid_payload(), "card_token": ""})
    with pytest.raises(ValidationError):
        CrearPagoRequest(**{**_valid_payload(), "payment_method_id": ""})
    with pytest.raises(ValidationError):
        CrearPagoRequest(**{**_valid_payload(), "pedido_id": 0})


def test_pago_read_serializes_monto_two_decimals_and_status_literal():
    now = datetime(2026, 12, 21, 12, 0, tzinfo=timezone.utc)
    pago = PagoRead(
        id=1,
        pedido_id=15,
        mp_payment_id="ORD-1",
        mp_status="pending",
        mp_status_detail=None,
        external_reference="15",
        monto=Decimal("2550.00"),
        created_at=now,
        updated_at=now,
    )

    data = pago.model_dump(mode="json")

    assert data["monto"] == 2550.0
    assert data["mp_status"] == "pending"
    assert data["external_reference"] == "15"

    rounded = PagoRead(
        id=2,
        pedido_id=15,
        mp_payment_id=None,
        mp_status="approved",
        mp_status_detail="accredited",
        external_reference="15",
        monto=Decimal("10.556"),
        created_at=now,
        updated_at=now,
    )
    assert rounded.model_dump(mode="json")["monto"] == 10.56


def test_pago_read_rejects_unknown_status():
    now = datetime(2026, 12, 21, 12, 0, tzinfo=timezone.utc)

    with pytest.raises(ValidationError):
        PagoRead(
            id=1,
            pedido_id=15,
            mp_payment_id=None,
            mp_status="unknown",
            mp_status_detail=None,
            external_reference="15",
            monto=Decimal("10.00"),
            created_at=now,
            updated_at=now,
        )


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "bad_payload",
    [
        {**_valid_payload(), "card_number": "4111111111111111"},
        {**_valid_payload(), "cvv": "123"},
        {**_valid_payload(), "expiration": "12/2030"},
        {**_valid_payload(), "idempotency_key": "client-key"},
        {"pedido_id": 15},
    ],
)
async def test_validation_errors_map_to_400_field_errors(bad_payload):
    app = FastAPI()
    register_exception_handlers(app)

    @app.post("/pagos/crear")
    async def endpoint(body: CrearPagoRequest):
        return {"ok": True}

    transport = ASGITransport(app=app, raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.post("/pagos/crear", json=bad_payload)

    assert response.status_code == 400
    assert response.headers["content-type"].startswith("application/problem+json")
    body = response.json()
    assert body["status"] == 400
    assert body["errors"]
    assert all("field" in error and "message" in error for error in body["errors"])
