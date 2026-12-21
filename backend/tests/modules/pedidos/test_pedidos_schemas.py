from __future__ import annotations

from decimal import Decimal

import pytest
from pydantic import ValidationError

from app.modules.pedidos.schemas import (
    AvanzarEstadoRequest,
    CrearPedidoRequest,
    DetallePedidoRead,
    HistorialRead,
    PedidoCreateResponse,
    PedidoEstadoResponse,
    ValidarPedidoRequest,
)


def _payload(**overrides):
    payload = {
        "direccion_id": 1,
        "forma_pago_codigo": "MERCADOPAGO",
        "items": [{"producto_id": 10, "cantidad": 2}],
    }
    payload.update(overrides)
    return payload


def test_create_order_request_accepts_minimal_valid_payload():
    request = CrearPedidoRequest.model_validate(_payload())

    assert request.direccion_id == 1
    assert request.forma_pago_codigo == "MERCADOPAGO"
    assert request.notas is None
    assert request.items[0].exclusiones == []
    assert request.items[0].nota is None
    assert request.items[0].precio_unitario is None


def test_create_order_request_rejects_empty_items():
    with pytest.raises(ValidationError):
        CrearPedidoRequest.model_validate(_payload(items=[]))


def test_create_order_request_rejects_quantity_zero():
    with pytest.raises(ValidationError):
        CrearPedidoRequest.model_validate(_payload(items=[{"producto_id": 10, "cantidad": 0}]))


def test_create_order_request_rejects_missing_required_fields():
    with pytest.raises(ValidationError) as exc:
        CrearPedidoRequest.model_validate({"items": [{"producto_id": 10, "cantidad": 1}]})
    fields = {e["loc"][0] for e in exc.value.errors()}
    assert "direccion_id" in fields
    assert "forma_pago_codigo" in fields


def test_create_order_request_rejects_unknown_fields():
    with pytest.raises(ValidationError) as exc:
        CrearPedidoRequest.model_validate(_payload(usuario_id=99))
    assert any(e["loc"][-1] == "usuario_id" for e in exc.value.errors())

    with pytest.raises(ValidationError) as exc_item:
        CrearPedidoRequest.model_validate(
            _payload(items=[{"producto_id": 10, "cantidad": 1, "extra": True}])
        )
    assert any(e["loc"][-1] == "extra" for e in exc_item.value.errors())


def test_create_order_request_rejects_more_than_100_items():
    items = [{"producto_id": 10, "cantidad": 1} for _ in range(101)]
    with pytest.raises(ValidationError):
        CrearPedidoRequest.model_validate(_payload(items=items))


def test_create_order_request_validates_direccion_id_positive():
    with pytest.raises(ValidationError):
        CrearPedidoRequest.model_validate(_payload(direccion_id=0))


def test_money_response_fields_serialize_with_two_decimals():
    response = PedidoCreateResponse.model_validate(
        {
            "id": 1,
            "estado_codigo": "PENDIENTE",
            "forma_pago_codigo": "MERCADOPAGO",
            "subtotal": Decimal("2500.00"),
            "costo_envio": Decimal("50.00"),
            "total": Decimal("2550.00"),
            "notas": None,
            "direccion_snapshot": {
                "direccion_id": 3,
                "calle": "Av. Siempre Viva",
                "numero": "742",
                "piso_departamento": "2B",
                "ciudad": "Springfield",
                "codigo_postal": "1234",
            },
            "items": [
                {
                    "producto_id": 10,
                    "nombre_snapshot": "Milanesa",
                    "precio_snapshot": Decimal("1250.00"),
                    "cantidad": 2,
                    "personalizacion": [5],
                    "nota": "Sin cebolla",
                    "subtotal": Decimal("2500.00"),
                }
            ],
            "created_at": "2026-12-21T12:00:00Z",
        }
    )

    data = response.model_dump(mode="json")
    assert data["subtotal"] == 2500.0
    assert data["costo_envio"] == 50.0
    assert data["total"] == 2550.0
    assert data["items"][0]["precio_snapshot"] == 1250.0
    assert data["items"][0]["subtotal"] == 2500.0
    assert data["direccion_snapshot"]["calle"] == "Av. Siempre Viva"

    detail = DetallePedidoRead.model_validate(
        {
            "producto_id": 10,
            "nombre_snapshot": "Milanesa",
            "precio_snapshot": Decimal("1250.005"),
            "cantidad": 1,
            "subtotal": Decimal("1250.005"),
        }
    )
    assert detail.model_dump(mode="json")["precio_snapshot"] == 1250.01


def _validation_payload(**overrides):
    payload = {
        "items": [
            {
                "producto_id": 10,
                "cantidad": 1,
                "precio_unitario": "100.00",
            }
        ]
    }
    payload.update(overrides)
    return payload


def test_validation_request_accepts_valid_payload():
    request = ValidarPedidoRequest.model_validate(_validation_payload())

    assert request.items[0].producto_id == 10
    assert request.items[0].exclusiones == []
    assert request.items[0].precio_unitario == Decimal("100.00")


def test_validation_request_rejects_empty_items():
    with pytest.raises(ValidationError):
        ValidarPedidoRequest.model_validate(_validation_payload(items=[]))


def test_validation_request_rejects_quantity_zero():
    with pytest.raises(ValidationError):
        ValidarPedidoRequest.model_validate(
            _validation_payload(items=[{"producto_id": 10, "cantidad": 0, "precio_unitario": "100.00"}])
        )


def test_validation_request_requires_precio_unitario():
    with pytest.raises(ValidationError) as exc:
        ValidarPedidoRequest.model_validate(_validation_payload(items=[{"producto_id": 10, "cantidad": 1}]))
    assert any("precio_unitario" in e["loc"] for e in exc.value.errors())


def test_validation_request_rejects_unknown_fields():
    with pytest.raises(ValidationError):
        ValidarPedidoRequest.model_validate(_validation_payload(extra=True))

    with pytest.raises(ValidationError):
        ValidarPedidoRequest.model_validate(
            _validation_payload(items=[{"producto_id": 10, "cantidad": 1, "precio_unitario": "1.00", "x": 1}])
        )


def test_advance_state_request_normalizes_state_and_motive():
    request = AvanzarEstadoRequest.model_validate(
        {"nuevo_estado": " en_prep ", "motivo": "  Listo para cocina  "}
    )

    assert request.nuevo_estado == "EN_PREP"
    assert request.motivo == "Listo para cocina"

    lowercase = AvanzarEstadoRequest.model_validate({"nuevo_estado": "cancelado", "motivo": None})
    assert lowercase.nuevo_estado == "CANCELADO"
    assert lowercase.motivo is None


@pytest.mark.parametrize(
    "payload",
    [
        {"nuevo_estado": "DESCONOCIDO"},
        {"nuevo_estado": ""},
        {},
        {"nuevo_estado": "CONFIRMADO", "extra": True},
        {"nuevo_estado": "EN_PREP", "motivo": "x" * 501},
        {"nuevo_estado": 123},
    ],
)
def test_advance_state_request_rejects_invalid_payloads(payload):
    with pytest.raises(ValidationError):
        AvanzarEstadoRequest.model_validate(payload)


def test_advance_state_request_rejects_unknown_field_and_long_motive_by_field_name():
    with pytest.raises(ValidationError) as exc_extra:
        AvanzarEstadoRequest.model_validate({"nuevo_estado": "EN_PREP", "extra": True})
    assert any(e["loc"][-1] == "extra" for e in exc_extra.value.errors())

    with pytest.raises(ValidationError) as exc_motive:
        AvanzarEstadoRequest.model_validate({"nuevo_estado": "CANCELADO", "motivo": "x" * 501})
    assert any(e["loc"][-1] == "motivo" for e in exc_motive.value.errors())

    with pytest.raises(ValidationError) as exc_state:
        AvanzarEstadoRequest.model_validate({"nuevo_estado": "DESCONOCIDO"})
    assert any(e["loc"][-1] == "nuevo_estado" for e in exc_state.value.errors())


def test_pedido_estado_response_serializes_total_with_two_decimals():
    response = PedidoEstadoResponse.model_validate(
        {
            "id": 7,
            "estado_codigo": "EN_PREP",
            "total": Decimal("2550.005"),
            "created_at": "2026-12-21T12:00:00Z",
            "updated_at": "2026-12-21T12:01:00Z",
        }
    )

    data = response.model_dump(mode="json")
    assert data == {
        "id": 7,
        "estado_codigo": "EN_PREP",
        "total": 2550.01,
        "created_at": "2026-12-21T12:00:00Z",
        "updated_at": "2026-12-21T12:01:00Z",
    }


def test_historial_read_accepts_system_and_initial_entries():
    initial = HistorialRead.model_validate(
        {
            "id": 1,
            "pedido_id": 7,
            "estado_desde": None,
            "estado_nuevo": "PENDIENTE",
            "usuario_id": 3,
            "actor": "Ada Lovelace",
            "motivo": None,
            "created_at": "2026-12-21T12:00:00Z",
        }
    )
    system = HistorialRead.model_validate(
        {
            "id": 2,
            "pedido_id": 7,
            "estado_desde": "PENDIENTE",
            "estado_nuevo": "CONFIRMADO",
            "usuario_id": None,
            "actor": "SISTEMA",
            "motivo": "Pago confirmado",
            "created_at": "2026-12-21T12:01:00Z",
        }
    )

    assert initial.estado_desde is None
    assert initial.actor == "Ada Lovelace"
    assert system.usuario_id is None
    assert system.actor == "SISTEMA"
    assert system.motivo == "Pago confirmado"
    assert system.model_dump(mode="json")["created_at"] == "2026-12-21T12:01:00Z"
