from __future__ import annotations

import asyncio
import hashlib
import secrets
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import bcrypt
import jwt

from app.core.config import get_settings

ALGORITHM = "HS256"


def hash_password(password: str) -> str:
    password_bytes = password.encode("utf-8")
    hashed = bcrypt.hashpw(password_bytes, bcrypt.gensalt(rounds=get_settings().BCRYPT_ROUNDS))
    return hashed.decode("utf-8")


async def hash_password_async(password: str) -> str:
    return await asyncio.to_thread(hash_password, password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except (ValueError, TypeError):
        return False


async def verify_password_async(password: str, password_hash: str) -> bool:
    return await asyncio.to_thread(verify_password, password, password_hash)


def create_access_token(
    *,
    subject: str,
    email: str,
    roles: list[str],
    expires_minutes: int | None = None,
) -> str:
    settings = get_settings()
    expire_minutes = expires_minutes if expires_minutes is not None else settings.ACCESS_TOKEN_EXPIRE_MINUTES
    now = datetime.now(UTC)
    expire = now + timedelta(minutes=expire_minutes)
    payload: dict[str, Any] = {
        "sub": str(subject),
        "email": email,
        "roles": roles,
        "iat": now,
        "exp": expire,
        "jti": str(uuid.uuid4()),
        "iss": settings.JWT_ISSUER,
        "aud": settings.JWT_AUDIENCE,
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=ALGORITHM)


def decode_token(token: str) -> dict[str, Any]:
    settings = get_settings()
    # algorithms must be fixed to HS256 to avoid algorithm confusion.
    return jwt.decode(
        token,
        settings.SECRET_KEY,
        algorithms=[ALGORITHM],
        issuer=settings.JWT_ISSUER,
        audience=settings.JWT_AUDIENCE,
        options={"require": ["sub", "exp", "iat", "jti", "iss", "aud"]},
    )


def create_refresh_token() -> str:
    """Return a high-entropy opaque refresh token with no embedded claims."""
    return secrets.token_urlsafe(48)


def hash_refresh_token(token: str) -> str:
    """Store only a deterministic SHA-256 hex digest of the opaque token."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def access_token_expires_in() -> int:
    return get_settings().ACCESS_TOKEN_EXPIRE_MINUTES * 60
