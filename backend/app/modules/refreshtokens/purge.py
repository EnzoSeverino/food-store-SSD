from __future__ import annotations

import argparse
import asyncio
import sys

from app.core.database import dispose_engine
from app.core.uow import UnitOfWork
from app.modules.refreshtokens.service import purge_expired_refresh_tokens


async def run_purge(*, retention_days: int = 30) -> int:
    try:
        async with UnitOfWork() as uow:
            return await purge_expired_refresh_tokens(uow, retention_days=retention_days)
    finally:
        await dispose_engine()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Purge expired or revoked refresh tokens older than the retention window."
    )
    parser.add_argument(
        "--retention-days",
        type=int,
        default=30,
        help="Days to retain expired/revoked refresh tokens (default: 30).",
    )
    args = parser.parse_args(argv)
    if args.retention_days < 0:
        parser.error("--retention-days must be zero or greater")

    if sys.platform == "win32":
        deleted = asyncio.run(
            run_purge(retention_days=args.retention_days),
            loop_factory=asyncio.SelectorEventLoop,
        )
    else:
        deleted = asyncio.run(run_purge(retention_days=args.retention_days))

    print(f"Purged {deleted} refresh token(s).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
