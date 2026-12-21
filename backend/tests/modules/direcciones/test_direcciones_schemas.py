from __future__ import annotations

import pytest
from pydantic import ValidationError

from app.modules.direcciones.schemas import AddressCreateRequest


def test_address_payload_rejects_missing_required_fields():
    with pytest.raises(ValidationError) as exc:
        AddressCreateRequest.model_validate({"calle": "Calle", "numero": "1"})
    fields = {e["loc"][0] for e in exc.value.errors()}
    assert "ciudad" in fields
    assert "codigo_postal" in fields


def test_address_payload_rejects_client_supplied_user_identifier():
    with pytest.raises(ValidationError) as exc:
        AddressCreateRequest.model_validate(
            {
                "calle": "Calle",
                "numero": "1",
                "ciudad": "C",
                "codigo_postal": "1000",
                "usuario_id": 99,
            }
        )
    assert any(e["loc"][0] == "usuario_id" for e in exc.value.errors())
