from __future__ import annotations

import pytest
from pydantic import ValidationError

from app.modules.admin.schemas import (
    ActualizarUsuarioAdminRequest,
    CambiarEstadoUsuarioRequest,
)

VALID_PAYLOAD = {
    "nombre": "Ada",
    "apellido": "Lovelace",
    "email": "ada@example.com",
    "roles": ["CLIENT"],
}


def _error_fields(exc: ValidationError) -> set[str]:
    return {".".join(str(part) for part in error["loc"]) for error in exc.errors()}


def test_valid_update_payload_normalizes_email_and_sanitizes_names():
    data = ActualizarUsuarioAdminRequest(
        nombre="<b>Ada</b>",
        apellido="  Lovelace  ",
        email="New.User@Example.com",
        roles=["ADMIN", "STOCK"],
    )

    assert data.nombre == "Ada"
    assert data.apellido == "Lovelace"
    assert data.email == "new.user@example.com"
    assert data.roles == ["ADMIN", "STOCK"]


def test_roles_are_deduplicated_preserving_first_occurrence():
    data = ActualizarUsuarioAdminRequest(
        **{**VALID_PAYLOAD, "roles": ["PEDIDOS", "CLIENT", "PEDIDOS", "CLIENT"]}
    )

    assert data.roles == ["PEDIDOS", "CLIENT"]


@pytest.mark.parametrize(
    "overrides, expected_field",
    [
        ({"nombre": "A"}, "nombre"),
        ({"nombre": "x" * 81}, "nombre"),
        ({"apellido": "A"}, "apellido"),
        ({"apellido": "x" * 81}, "apellido"),
        ({"email": "not-an-email"}, "email"),
        ({"roles": []}, "roles"),
        ({"roles": ["ADMIN", "UNKNOWN"]}, "roles"),
        ({"roles": ["CLIENT", "CLIENT", "ADMIN", "STOCK", "PEDIDOS"]}, "roles"),
    ],
)
def test_invalid_update_payloads_are_rejected(overrides, expected_field):
    with pytest.raises(ValidationError) as excinfo:
        ActualizarUsuarioAdminRequest(**{**VALID_PAYLOAD, **overrides})

    assert any(field == expected_field or field.startswith(f"{expected_field}.") for field in _error_fields(excinfo.value))


@pytest.mark.parametrize("missing", ["nombre", "apellido", "email", "roles"])
def test_missing_required_fields_are_rejected(missing):
    payload = {key: value for key, value in VALID_PAYLOAD.items() if key != missing}

    with pytest.raises(ValidationError) as excinfo:
        ActualizarUsuarioAdminRequest(**payload)

    assert missing in _error_fields(excinfo.value)


@pytest.mark.parametrize("extra", [{"activo": False}, {"password_hash": "x"}, {"role": "ADMIN"}])
def test_unknown_fields_are_rejected(extra):
    with pytest.raises(ValidationError) as excinfo:
        ActualizarUsuarioAdminRequest(**{**VALID_PAYLOAD, **extra})

    assert set(extra).intersection(_error_fields(excinfo.value))


@pytest.mark.parametrize("value", [True, False])
def test_change_status_accepts_strict_booleans(value):
    data = CambiarEstadoUsuarioRequest(activo=value)

    assert data.activo is value


@pytest.mark.parametrize("value", ["true", "false", "1", 1, 0, None, [], {}])
def test_change_status_rejects_non_boolean_values(value):
    with pytest.raises(ValidationError) as excinfo:
        CambiarEstadoUsuarioRequest(activo=value)

    assert "activo" in _error_fields(excinfo.value)


def test_change_status_requires_the_activo_field():
    with pytest.raises(ValidationError) as excinfo:
        CambiarEstadoUsuarioRequest()

    assert "activo" in _error_fields(excinfo.value)


def test_change_status_rejects_unknown_fields():
    with pytest.raises(ValidationError):
        CambiarEstadoUsuarioRequest(activo=True, otro="x")
