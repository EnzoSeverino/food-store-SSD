from datetime import datetime, timedelta, timezone

import pytest

from app.core.config import get_settings
from app.core.database import reset_database_state
from app.core.security import hash_password
from app.core.uow import UnitOfWork
from app.modules.refreshtokens.service import (
    issue_refresh_token,
    revoke_refresh_token,
    rotate_refresh_token,
)
from app.modules.usuarios.model import Usuario
from app.shared.errors import UnauthorizedError


def _set_env(monkeypatch, database_url: str) -> None:
    monkeypatch.setenv("DATABASE_URL", database_url)
    monkeypatch.setenv("SECRET_KEY", "s" * 64)
    monkeypatch.setenv("CORS_ORIGINS", "http://localhost:5173")
    monkeypatch.setenv("ACCESS_TOKEN_EXPIRE_MINUTES", "30")
    monkeypatch.setenv("REFRESH_TOKEN_EXPIRE_DAYS", "7")
    get_settings.cache_clear()
    reset_database_state()


async def _seed_user(email: str = "refresh@example.com") -> int:
    async with UnitOfWork() as uow:
        user = await uow.usuarios.create(
            Usuario(
                nombre="Refresh",
                apellido="Tester",
                email=email,
                password_hash=hash_password("Secret123"),
            )
        )
        return user.id


@pytest.mark.asyncio
async def test_rotation_revokes_the_previous_token(monkeypatch, settings):
    _set_env(monkeypatch, settings.TEST_DATABASE_URL)
    user_id = await _seed_user()

    async with UnitOfWork() as uow:
        first = await issue_refresh_token(uow, usuario_id=user_id)

    async with UnitOfWork() as uow:
        outcome = await rotate_refresh_token(uow, raw_token=first.token)

    assert outcome.replay_detected is False
    assert outcome.issued is not None
    assert outcome.issued.token != first.token

    async with UnitOfWork() as uow:
        rows = await uow.refresh_tokens.list_all()
    by_id = {row.id: row for row in rows}
    assert by_id[first.entity.id].revoked_at is not None
    assert by_id[outcome.issued.entity.id].revoked_at is None


@pytest.mark.asyncio
async def test_replay_revokes_every_active_token(monkeypatch, settings):
    _set_env(monkeypatch, settings.TEST_DATABASE_URL)
    user_id = await _seed_user()

    async with UnitOfWork() as uow:
        first = await issue_refresh_token(uow, usuario_id=user_id)

    async with UnitOfWork() as uow:
        rotated = await rotate_refresh_token(uow, raw_token=first.token)

    async with UnitOfWork() as uow:
        outcome = await rotate_refresh_token(uow, raw_token=first.token)
        assert outcome.replay_detected is True
        assert outcome.issued is None

    async with UnitOfWork() as uow:
        rows = await uow.refresh_tokens.list_all()
        # The token that was the "latest" before the replay is revoked too.
        latest = next(row for row in rows if row.id == rotated.issued.entity.id)
        assert latest.revoked_at is not None
        # Presenting the most recent token after the replay is another replay
        # (the router turns this outcome into a 401).
        again = await rotate_refresh_token(uow, raw_token=rotated.issued.token)
        assert again.replay_detected is True
        assert again.issued is None


@pytest.mark.asyncio
async def test_expired_token_does_not_issue_a_replacement(monkeypatch, settings):
    _set_env(monkeypatch, settings.TEST_DATABASE_URL)
    user_id = await _seed_user()

    long_ago = datetime.now(timezone.utc) - timedelta(days=8)
    async with UnitOfWork() as uow:
        expired = await issue_refresh_token(uow, usuario_id=user_id, now=long_ago)

    async with UnitOfWork() as uow:
        with pytest.raises(UnauthorizedError):
            await rotate_refresh_token(uow, raw_token=expired.token)

    async with UnitOfWork() as uow:
        rows = await uow.refresh_tokens.list_all()
    assert len(rows) == 1
    assert rows[0].revoked_at is None


@pytest.mark.asyncio
async def test_unknown_token_does_not_touch_existing_tokens(monkeypatch, settings):
    _set_env(monkeypatch, settings.TEST_DATABASE_URL)
    user_id = await _seed_user()

    async with UnitOfWork() as uow:
        await issue_refresh_token(uow, usuario_id=user_id)

    async with UnitOfWork() as uow:
        with pytest.raises(UnauthorizedError):
            await rotate_refresh_token(uow, raw_token="not-a-real-token")

    async with UnitOfWork() as uow:
        rows = await uow.refresh_tokens.list_all()
    assert len(rows) == 1
    assert rows[0].revoked_at is None


@pytest.mark.asyncio
async def test_logout_revokes_only_tokens_of_the_owner(monkeypatch, settings):
    _set_env(monkeypatch, settings.TEST_DATABASE_URL)
    owner_id = await _seed_user("owner@example.com")
    other_id = await _seed_user("other@example.com")

    async with UnitOfWork() as uow:
        owner_token = await issue_refresh_token(uow, usuario_id=owner_id)

    async with UnitOfWork() as uow:
        assert await revoke_refresh_token(uow, raw_token=owner_token.token, usuario_id=other_id) is False

    async with UnitOfWork() as uow:
        assert await revoke_refresh_token(uow, raw_token=owner_token.token, usuario_id=owner_id) is True

    async with UnitOfWork() as uow:
        rows = await uow.refresh_tokens.list_all()
    assert rows[0].revoked_at is not None
