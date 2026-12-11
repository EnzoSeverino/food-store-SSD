import pytest

from app.shared.errors import (
    AppError,
    ConflictError,
    ForbiddenError,
    InputValidationError,
    NotFoundError,
    RateLimitError,
    UnauthorizedError,
)


@pytest.mark.parametrize(
    "exc_cls,status,type_slug",
    [
        (NotFoundError, 404, "not-found"),
        (ConflictError, 409, "conflict"),
        (UnauthorizedError, 401, "unauthorized"),
        (ForbiddenError, 403, "forbidden"),
        (InputValidationError, 400, "validation"),
        (RateLimitError, 429, "rate-limit"),
    ],
)
def test_subclass_status_and_type(exc_cls, status, type_slug):
    exc = exc_cls("detail")
    assert exc.status == status
    assert exc.type == f"urn:foodstore:error:{type_slug}"
    assert exc.detail == "detail"


def test_unauthorized_sets_www_authenticate_header():
    exc = UnauthorizedError()
    assert exc.headers["WWW-Authenticate"] == "Bearer"


def test_input_validation_error_holds_field_errors():
    exc = InputValidationError(errors=[{"field": "body.name", "message": "required"}])
    assert exc.status == 400
    assert exc.errors == [{"field": "body.name", "message": "required"}]


def test_app_error_is_exception():
    with pytest.raises(AppError):
        raise NotFoundError()
