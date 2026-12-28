from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest

from app.core.uow import UnitOfWork
from app.modules.refreshtokens.model import RefreshToken
from app.modules.refreshtokens.service import purge_expired_refresh_tokens
from tests.modules.auth.helpers import seed_role, seed_user


@pytest.mark.asyncio
async def test_purge_expired_refresh_tokens_removes_only_stale_rows(db_session_factory):
    await seed_role()
    user_id = await seed_user(email="purge@example.com")
    now = datetime(2026, 12, 26, 12, 0, tzinfo=UTC)

    async with UnitOfWork(db_session_factory) as uow:
        await uow.refresh_tokens.create(
            RefreshToken(
                usuario_id=user_id,
                token_hash="a" * 64,
                expires_at=now - timedelta(days=31),
                revoked_at=None,
            )
        )
        await uow.refresh_tokens.create(
            RefreshToken(
                usuario_id=user_id,
                token_hash="b" * 64,
                expires_at=now + timedelta(days=5),
                revoked_at=now - timedelta(days=31),
            )
        )
        await uow.refresh_tokens.create(
            RefreshToken(
                usuario_id=user_id,
                token_hash="c" * 64,
                expires_at=now - timedelta(days=10),
                revoked_at=None,
            )
        )
        await uow.refresh_tokens.create(
            RefreshToken(
                usuario_id=user_id,
                token_hash="d" * 64,
                expires_at=now + timedelta(days=7),
                revoked_at=now - timedelta(days=5),
            )
        )
        await uow.refresh_tokens.create(
            RefreshToken(
                usuario_id=user_id,
                token_hash="e" * 64,
                expires_at=now + timedelta(days=7),
                revoked_at=None,
            )
        )

    async with UnitOfWork(db_session_factory) as uow:
        deleted = await purge_expired_refresh_tokens(uow, retention_days=30, now=now)
    assert deleted == 2

    async with UnitOfWork(db_session_factory) as uow:
        deleted_again = await purge_expired_refresh_tokens(uow, retention_days=30, now=now)
        remaining = {row.token_hash[0] for row in await uow.refresh_tokens.list_all()}

    assert deleted_again == 0
    assert remaining == {"c", "d", "e"}


@pytest.mark.asyncio
async def test_purge_expired_refresh_tokens_rejects_negative_retention(db_session_factory):
    async with UnitOfWork(db_session_factory) as uow:
        with pytest.raises(ValueError, match="retention_days"):
            await purge_expired_refresh_tokens(uow, retention_days=-1)
