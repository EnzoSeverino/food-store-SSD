from __future__ import annotations

from urllib.parse import urlsplit

from fastapi import Request, Response

from app.core.config import Settings, get_settings
from app.shared.errors import ForbiddenError


def set_refresh_cookie(
    response: Response,
    raw_token: str,
    settings: Settings | None = None,
) -> None:
    cfg = settings or get_settings()
    response.set_cookie(
        key=cfg.REFRESH_COOKIE_NAME,
        value=raw_token,
        max_age=cfg.REFRESH_TOKEN_EXPIRE_DAYS * 86400,
        path=cfg.REFRESH_COOKIE_PATH,
        httponly=True,
        secure=cfg.cookie_secure,
        samesite=cfg.COOKIE_SAMESITE,
    )


def clear_refresh_cookie(
    response: Response,
    settings: Settings | None = None,
) -> None:
    cfg = settings or get_settings()
    response.delete_cookie(
        key=cfg.REFRESH_COOKIE_NAME,
        path=cfg.REFRESH_COOKIE_PATH,
        httponly=True,
        secure=cfg.cookie_secure,
        samesite=cfg.COOKIE_SAMESITE,
    )


def validate_cookie_origin(
    request: Request,
    settings: Settings | None = None,
) -> None:
    """Reject cross-origin requests carrying session cookies outside CORS_ORIGINS."""
    cfg = settings or get_settings()
    allowed = {origin.rstrip("/") for origin in cfg.CORS_ORIGINS}

    origin = request.headers.get("origin")
    if origin:
        if origin.rstrip("/") not in allowed:
            raise ForbiddenError("Origin not allowed")
        return

    referer = request.headers.get("referer")
    if referer:
        parts = urlsplit(referer)
        if not parts.scheme or not parts.netloc:
            raise ForbiddenError("Origin not allowed")
        referer_origin = f"{parts.scheme}://{parts.netloc}".rstrip("/")
        if referer_origin not in allowed:
            raise ForbiddenError("Origin not allowed")
