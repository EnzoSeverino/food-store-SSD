import pytest
from pydantic import ValidationError

from app.modules.auth.schemas import (
    LoginRequest,
    LogoutRequest,
    RefreshRequest,
    RegisterRequest,
    TokenResponse,
    UserResponse,
)


def _register_payload(**overrides):
    data = {
        "nombre": "Ada",
        "apellido": "Lovelace",
        "email": "ada@example.com",
        "password": "Secret123",
    }
    data.update(overrides)
    return data


def test_register_request_normalizes_the_email():
    request = RegisterRequest(**_register_payload(email="ADA@Example.COM"))

    assert request.email == "ada@example.com"


def test_register_request_rejects_an_extra_role_field():
    with pytest.raises(ValidationError) as exc_info:
        RegisterRequest(**_register_payload(rol="ADMIN"))

    errors = exc_info.value.errors()
    assert any(error["loc"] == ("rol",) and error["type"] == "extra_forbidden" for error in errors)


def test_register_request_rejects_short_names():
    with pytest.raises(ValidationError) as exc_info:
        RegisterRequest(**_register_payload(nombre="A"))

    fields = {error["loc"][0] for error in exc_info.value.errors()}
    assert "nombre" in fields


def test_register_request_rejects_passwords_shorter_than_eight_bytes():
    with pytest.raises(ValidationError) as exc_info:
        RegisterRequest(**_register_payload(password="short"))

    fields = {error["loc"][0] for error in exc_info.value.errors()}
    assert "password" in fields


def test_register_request_rejects_passwords_longer_than_72_bytes():
    with pytest.raises(ValidationError):
        RegisterRequest(**_register_payload(password="a" * 73))


@pytest.mark.parametrize("short_password", ["😀😀", "áéíó", "ñ" * 7])
def test_register_request_rejects_short_multibyte_passwords(short_password):
    with pytest.raises(ValidationError) as exc_info:
        RegisterRequest(**_register_payload(password=short_password))
    fields = {error["loc"][0] for error in exc_info.value.errors()}
    assert "password" in fields


def test_register_request_accepts_8_multibyte_characters_within_72_bytes():
    request = RegisterRequest(**_register_payload(password="áéíóúñü!"))
    assert request.password == "áéíóúñü!"


def test_login_request_does_not_enforce_the_password_policy():
    request = LoginRequest(email="ADA@Example.COM", password="x")

    assert request.password == "x"
    assert request.email == "ada@example.com"


def test_refresh_and_logout_requests_require_the_token():
    assert RefreshRequest(refresh_token="token").refresh_token == "token"
    assert LogoutRequest(refresh_token="token").refresh_token == "token"

    with pytest.raises(ValidationError):
        RefreshRequest()


def test_token_response_defaults_to_bearer():
    response = TokenResponse(access_token="a", refresh_token="r", expires_in=1800)

    assert response.token_type == "bearer"
    assert response.expires_in == 1800


def test_user_response_has_no_password_hash_field():
    assert "password_hash" not in UserResponse.model_fields
