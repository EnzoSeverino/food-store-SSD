from __future__ import annotations

from typing import Any


class AppError(Exception):
    status: int = 500
    title: str = "Internal Server Error"
    type_slug: str = "internal"
    detail: str = "An internal error occurred."

    def __init__(
        self,
        detail: str | None = None,
        *,
        status: int | None = None,
        title: str | None = None,
        type_slug: str | None = None,
        errors: list[dict[str, Any]] | None = None,
        headers: dict[str, str] | None = None,
    ) -> None:
        self.detail = detail or self.__class__.detail
        self.status = status if status is not None else self.__class__.status
        self.title = title or self.__class__.title
        self.type_slug = type_slug or self.__class__.type_slug
        self.errors = errors or []
        self.headers = headers or {}
        super().__init__(self.detail)

    @property
    def type(self) -> str:
        return f"urn:foodstore:error:{self.type_slug}"


class NotFoundError(AppError):
    status = 404
    title = "Not Found"
    type_slug = "not-found"
    detail = "The requested resource was not found."


class ConflictError(AppError):
    status = 409
    title = "Conflict"
    type_slug = "conflict"
    detail = "The request conflicts with the current state of the resource."


class UnauthorizedError(AppError):
    status = 401
    title = "Unauthorized"
    type_slug = "unauthorized"
    detail = "Authentication is required."

    def __init__(self, detail: str | None = None, **kwargs: Any) -> None:
        headers = kwargs.pop("headers", None) or {}
        headers.setdefault("WWW-Authenticate", "Bearer")
        super().__init__(detail, headers=headers, **kwargs)


class ForbiddenError(AppError):
    status = 403
    title = "Forbidden"
    type_slug = "forbidden"
    detail = "You do not have permission to perform this action."


class InputValidationError(AppError):
    status = 400
    title = "Bad Request"
    type_slug = "validation"
    detail = "The request is invalid."

    def __init__(self, detail: str | None = None, *, errors: list[dict[str, Any]] | None = None, **kwargs: Any) -> None:
        super().__init__(detail, errors=errors, **kwargs)


class RateLimitError(AppError):
    status = 429
    title = "Too Many Requests"
    type_slug = "rate-limit"
    detail = "Rate limit exceeded."


class BadGatewayError(AppError):
    status = 502
    title = "Bad Gateway"
    type_slug = "bad-gateway"
    detail = "The upstream payment service failed."


class ServiceUnavailableError(AppError):
    status = 503
    title = "Service Unavailable"
    type_slug = "service-unavailable"
    detail = "The service is temporarily unavailable."
