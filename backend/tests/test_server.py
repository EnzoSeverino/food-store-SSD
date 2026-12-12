from __future__ import annotations

import asyncio
import sys

import pytest

from app.server import selector_loop_factory


def test_selector_loop_factory_builds_a_usable_loop() -> None:
    loop = selector_loop_factory()

    try:
        assert not loop.is_running()
        assert not loop.is_closed()
    finally:
        loop.close()


@pytest.mark.skipif(sys.platform != "win32", reason="ProactorEventLoop only exists on Windows")
def test_selector_loop_factory_avoids_proactor_on_windows() -> None:
    loop = selector_loop_factory()

    try:
        assert isinstance(loop, asyncio.SelectorEventLoop)
        assert not isinstance(loop, asyncio.ProactorEventLoop)
    finally:
        loop.close()
