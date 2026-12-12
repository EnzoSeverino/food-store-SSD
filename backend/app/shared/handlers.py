from __future__ import annotations

import logging
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.shared.errors import AppError

logger = logging.getLogger(__name__)

PROBLEM_MEDIA_TYPE = "application/problem+json"


def _problem(
    *,
    status: int,
    title: str,
    type_: str,
    detail: str,
    instance: str,
    errors: list[dict[str, Any]] | None = None,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    body: dict[str, Any] = {
        "type": type_,
        "title": title,
        "status": status,
        "detail": detail,
        "instance": instance,
    }
    if errors:
        body["errors"] = errors
    return JSONResponse(status_code=status, content=body, media_type=PROBLEM_MEDIA_TYPE, headers=headers)


def _loc_to_field(loc: Any) -> str:
    if not isinstance(loc, (list, tuple)):
        return str(loc)
    parts: list[str] = []
    for item in loc:
        if item in {"body", "query", "path", "header", "cookie"}:
            if not parts:
                parts.append(str(item))
            else:
                # keep location prefix only at start
                parts.append(str(item))
        else:
            parts.append(str(item))
    return ".".join(parts) if parts else "unknown"


def _validation_errors(exc: RequestValidationError) -> list[dict[str, str]]:
    errors: list[dict[str, str]] = []
    for err in exc.errors():
        loc = err.get("loc", [])
        # FastAPI puts ('body', ...) or ('query', ...) etc; keep as dot path.
        field = _loc_to_field(loc)
        message = err.get("msg", "Invalid value")
        errors.append({"field": field, "message": message})
    return errors


async def app_error_handler(request: Request, exc: AppError) -> JSONResponse:
    return _problem(
        status=exc.status,
        title=exc.title,
        type_=exc.type,
        detail=exc.detail,
        instance=str(request.url.path),
        errors=exc.errors or None,
        headers=exc.headers or None,
    )


async def request_validation_error_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    return _problem(
        status=400,
        title="Bad Request",
        type_="urn:foodstore:error:validation",
        detail="The request is invalid.",
        instance=str(request.url.path),
        errors=_validation_errors(exc),
    )


async def http_exception_handler(request: Request, exc: StarletteHTTPException) -> JSONResponse:
    # Normalize Starlette/FastAPI HTTP exceptions into our envelope.
    status = exc.status_code
    title_map = {
        400: "Bad Request",
        401: "Unauthorized",
        403: "Forbidden",
        404: "Not Found",
        405: "Method Not Allowed",
        409: "Conflict",
        429: "Too Many Requests",
    }
    title = title_map.get(status, "HTTP Error")
    type_slug = {
        400: "validation",
        401: "unauthorized",
        403: "forbidden",
        404: "not-found",
        405: "method-not-allowed",
        409: "conflict",
        429: "rate-limit",
    }.get(status, "http-error")
    detail = exc.detail if isinstance(exc.detail, str) and exc.detail else title
    headers = dict(exc.headers) if exc.headers else None
    return _problem(
        status=status,
        title=title,
        type_=f"urn:foodstore:error:{type_slug}",
        detail=detail,
        instance=str(request.url.path),
        headers=headers,
    )


def _retry_after_seconds(exc: RateLimitExceeded) -> int:
    """Return the limit window in seconds, never a bare zero/negative value."""
    item = getattr(getattr(exc, "limit", None), "limit", None)
    get_expiry = getattr(item, "get_expiry", None)
    if callable(get_expiry):
        try:
            seconds = int(get_expiry())
        except (TypeError, ValueError):
            seconds = 0
        if seconds > 0:
            return seconds

    headers = getattr(exc, "headers", None)
    if isinstance(headers, dict):
        try:
            seconds = int(headers.get("Retry-After", 0))
        except (TypeError, ValueError):
            seconds = 0
        if seconds > 0:
            return seconds

    return 1


async def rate_limit_error_handler(request: Request, exc: RateLimitExceeded) -> JSONResponse:
    limit_detail = getattr(exc, "detail", None) or str(exc)
    headers = {"Retry-After": str(_retry_after_seconds(exc))}
    return _problem(
        status=429,
        title="Too Many Requests",
        type_="urn:foodstore:error:rate-limit",
        detail=f"Rate limit exceeded: {limit_detail}",
        instance=str(request.url.path),
        headers=headers,
    )


async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled exception", exc_info=exc)
    return _problem(
        status=500,
        title="Internal Server Error",
        type_="urn:foodstore:error:internal",
        detail="An internal error occurred.",
        instance=str(request.url.path),
    )


def register_exception_handlers(app: FastAPI) -> None:
    app.add_exception_handler(AppError, app_error_handler)
    app.add_exception_handler(RequestValidationError, request_validation_error_handler)
    app.add_exception_handler(StarletteHTTPException, http_exception_handler)
    app.add_exception_handler(RateLimitExceeded, rate_limit_error_handler)
    app.add_exception_handler(Exception, unhandled_exception_handler)
