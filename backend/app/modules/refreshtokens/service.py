from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, or_, select, update

from app.core.config import get_settings
from app.core.security import create_refresh_token, hash_refresh_token
from app.core.uow import UnitOfWork
from app.modules.refreshtokens.model import RefreshToken
from app.shared.errors import UnauthorizedError


@dataclass
class IssuedRefreshToken:
    token: str
    entity: RefreshToken


@dataclass
class RotationOutcome:
    issued: IssuedRefreshToken | None = None
    replay_detected: bool = False


def _now() -> datetime:
    return datetime.now(UTC)


async def _find_for_update(uow: UnitOfWork, token_hash: str) -> RefreshToken | None:
    stmt = select(RefreshToken).where(RefreshToken.token_hash == token_hash).with_for_update()
    result = await uow.session.execute(stmt)
    return result.scalars().first()


async def issue_refresh_token(
    uow: UnitOfWork,
    *,
    usuario_id: int,
    now: datetime | None = None,
) -> IssuedRefreshToken:
    """Create an opaque refresh token and persist only its SHA-256 digest."""
    issued_at = now or _now()
    raw_token = create_refresh_token()
    entity = RefreshToken(
        usuario_id=usuario_id,
        token_hash=hash_refresh_token(raw_token),
        expires_at=issued_at + timedelta(days=get_settings().REFRESH_TOKEN_EXPIRE_DAYS),
    )
    entity = await uow.refresh_tokens.create(entity)
    return IssuedRefreshToken(token=raw_token, entity=entity)


async def revoke_all_active(
    uow: UnitOfWork,
    *,
    usuario_id: int,
    now: datetime | None = None,
) -> int:
    revoked_at = now or _now()
    stmt = (
        update(RefreshToken)
        .where(RefreshToken.usuario_id == usuario_id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=revoked_at)
    )
    result = await uow.session.execute(stmt)
    return result.rowcount or 0


async def revoke_refresh_token(
    uow: UnitOfWork,
    *,
    raw_token: str,
    usuario_id: int,
    now: datetime | None = None,
) -> bool:
    """Revoke a token only when it belongs to the authenticated user."""
    entity = await _find_for_update(uow, hash_refresh_token(raw_token))
    if entity is None or entity.usuario_id != usuario_id:
        return False
    if entity.revoked_at is None:
        await uow.refresh_tokens.update(entity, {"revoked_at": now or _now()})
    return True


async def rotate_refresh_token(
    uow: UnitOfWork,
    *,
    raw_token: str,
    now: datetime | None = None,
) -> RotationOutcome:
    """Rotate a valid token; replay revokes every active token of the user.

    Encapsulating exceptions are raised by the caller after the ``UnitOfWork``
    context commits, so a detected replay is persisted instead of rolled back.
    """
    rotated_at = now or _now()
    entity = await _find_for_update(uow, hash_refresh_token(raw_token))

    if entity is None:
        raise UnauthorizedError("Invalid refresh token")

    if entity.revoked_at is not None:
        await revoke_all_active(uow, usuario_id=entity.usuario_id, now=rotated_at)
        return RotationOutcome(replay_detected=True)

    if entity.expires_at <= rotated_at:
        raise UnauthorizedError("Refresh token expired")

    await uow.refresh_tokens.update(entity, {"revoked_at": rotated_at})
    issued = await issue_refresh_token(uow, usuario_id=entity.usuario_id, now=rotated_at)
    return RotationOutcome(issued=issued)


async def purge_expired_refresh_tokens(
    uow: UnitOfWork,
    *,
    retention_days: int = 30,
    now: datetime | None = None,
) -> int:
    """Delete refresh tokens expired or revoked before the retention cutoff."""
    if retention_days < 0:
        raise ValueError("retention_days must be zero or greater")
    cutoff = (now or _now()) - timedelta(days=retention_days)
    stmt = delete(RefreshToken).where(
        or_(
            RefreshToken.expires_at < cutoff,
            RefreshToken.revoked_at < cutoff,
        )
    )
    result = await uow.session.execute(stmt)
    return result.rowcount or 0
