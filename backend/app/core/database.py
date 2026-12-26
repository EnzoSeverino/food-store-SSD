from __future__ import annotations

from collections.abc import AsyncIterator

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import get_settings

_engine = None
_async_session_factory: async_sessionmaker[AsyncSession] | None = None


def create_engine(database_url: str | None = None):
    settings = get_settings()
    return create_async_engine(
        database_url or settings.DATABASE_URL,
        pool_pre_ping=True,
        pool_size=settings.DB_POOL_SIZE,
        max_overflow=settings.DB_MAX_OVERFLOW,
        pool_recycle=settings.DB_POOL_RECYCLE,
        pool_timeout=settings.DB_POOL_TIMEOUT,
    )


def create_session_factory(bind=None) -> async_sessionmaker[AsyncSession]:
    return async_sessionmaker(bind=bind or _get_or_create_engine(), expire_on_commit=False, class_=AsyncSession)


def _get_or_create_engine():
    global _engine
    if _engine is None:
        _engine = create_engine()
    return _engine


def get_async_session_factory() -> async_sessionmaker[AsyncSession]:
    global _async_session_factory
    if _async_session_factory is None:
        _async_session_factory = async_sessionmaker(
            bind=_get_or_create_engine(), expire_on_commit=False, class_=AsyncSession
        )
    return _async_session_factory


async def dispose_engine() -> None:
    if _engine is not None:
        await _engine.dispose()


async def check_database_ready() -> None:
    engine = _get_or_create_engine()
    async with engine.connect() as conn:
        await conn.execute(text("SELECT 1"))


def reset_database_state() -> None:
    global _engine, _async_session_factory
    _engine = None
    _async_session_factory = None


# Backwards-compatible lazy access
def __getattr__(name: str):
    if name == "engine":
        return _get_or_create_engine()
    if name == "async_session_factory":
        return get_async_session_factory()
    raise AttributeError(name)


async def get_session() -> AsyncIterator[AsyncSession]:
    session_factory = get_async_session_factory()
    async with session_factory() as session:
        yield session
