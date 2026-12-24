from __future__ import annotations

from datetime import datetime, timezone

import pytest
from pydantic import ValidationError

from app.modules.configuracion.schemas import (
    ActualizarConfiguracionRequest,
    ConfiguracionItemRead,
    ConfiguracionItemUpdate,
    ConfiguracionListResponse,
)


def test_item_read_serializes_null_audit_fields():
    item = ConfiguracionItemRead(
        clave="costo_envio",
        valor="50.00",
        tipo="decimal",
        actualizado_por_id=None,
        actualizado_por=None,
        actualizado_en=None,
    )

    assert item.model_dump(mode="json") == {
        "clave": "costo_envio",
        "valor": "50.00",
        "tipo": "decimal",
        "actualizado_por_id": None,
        "actualizado_por": None,
        "actualizado_en": None,
    }


def test_item_read_serializes_audit_fields_and_rejects_unknown_tipo():
    updated_at = datetime(2026, 12, 24, 15, 30, tzinfo=timezone.utc)
    item = ConfiguracionItemRead(
        clave="zona_entrega",
        valor="Rosario",
        tipo="texto",
        actualizado_por_id=7,
        actualizado_por="Ada Lovelace",
        actualizado_en=updated_at,
    )

    dumped = item.model_dump(mode="json")

    assert dumped["tipo"] == "texto"
    assert dumped["actualizado_por_id"] == 7
    assert dumped["actualizado_por"] == "Ada Lovelace"
    assert dumped["actualizado_en"].startswith("2026-12-24T15:30:00")

    with pytest.raises(ValidationError):
        ConfiguracionItemRead(
            clave="costo_envio",
            valor="50.00",
            tipo="entero",
            actualizado_por_id=None,
            actualizado_por=None,
            actualizado_en=None,
        )


def test_list_response_wraps_items_and_forbids_extra_fields():
    response = ConfiguracionListResponse(items=[])

    assert response.model_dump(mode="json") == {"items": []}

    with pytest.raises(ValidationError):
        ConfiguracionListResponse(items=[], total=0)


def test_update_request_requires_non_empty_items_and_forbids_extra_fields():
    request = ActualizarConfiguracionRequest(items=[{"clave": "costo_envio", "valor": "60"}])

    assert request.items[0].clave == "costo_envio"

    with pytest.raises(ValidationError):
        ActualizarConfiguracionRequest(items=[])
    with pytest.raises(ValidationError):
        ActualizarConfiguracionRequest(items=[{"clave": "costo_envio", "valor": "60"}], extra=1)
    with pytest.raises(ValidationError):
        ActualizarConfiguracionRequest(items=[])


def test_update_item_forbids_extra_fields_and_enforces_bounds():
    item = ConfiguracionItemUpdate(clave="k" * 50, valor="v" * 255)

    assert len(item.clave) == 50
    assert len(item.valor) == 255

    with pytest.raises(ValidationError):
        ConfiguracionItemUpdate(clave="", valor="60")
    with pytest.raises(ValidationError):
        ConfiguracionItemUpdate(clave="k" * 51, valor="60")
    with pytest.raises(ValidationError):
        ConfiguracionItemUpdate(clave="costo_envio", valor="v" * 256)
    with pytest.raises(ValidationError):
        ConfiguracionItemUpdate(clave="costo_envio", valor="60", extra="nope")
    with pytest.raises(ValidationError):
        ConfiguracionItemUpdate(clave="   ", valor="60")
