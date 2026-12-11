import pytest
from sqlalchemy import text

from app.core.config import Settings
from app.core.database import create_engine, create_session_factory


@pytest.mark.asyncio
async def test_select_one_with_fixture_engine_first():
    settings = Settings()
    engine = create_engine(settings.TEST_DATABASE_URL, use_null_pool=True)
    session_factory = create_session_factory(engine)
    try:
        async with session_factory() as session:
            result = await session.execute(text("SELECT 1"))
            assert result.scalar_one() == 1
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_select_one_with_fixture_engine_second():
    settings = Settings()
    engine = create_engine(settings.TEST_DATABASE_URL, use_null_pool=True)
    session_factory = create_session_factory(engine)
    try:
        async with session_factory() as session:
            result = await session.execute(text("SELECT 1"))
            assert result.scalar_one() == 1
    finally:
        await engine.dispose()
