"""Development server entrypoint.

Windows' default ``ProactorEventLoop`` cannot drive async psycopg, and uvicorn's
built-in ``--loop asyncio`` factory resolves to ``ProactorEventLoop`` on win32.
Start the API through this module so the app always runs on a loop psycopg
supports::

    python -m app.server
"""

from __future__ import annotations

import asyncio
import sys

import uvicorn


def selector_loop_factory() -> asyncio.AbstractEventLoop:
    """Build the event loop uvicorn must run the application on."""
    if sys.platform == "win32":
        # psycopg raises InterfaceError when used on a ProactorEventLoop.
        return asyncio.SelectorEventLoop()
    return asyncio.new_event_loop()


def main() -> None:
    uvicorn.run(
        "app.main:app",
        host="127.0.0.1",
        port=8000,
        reload=True,
        loop="app.server:selector_loop_factory",
    )


if __name__ == "__main__":
    main()
