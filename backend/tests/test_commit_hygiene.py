"""CE-10 guard: database session commit/rollback belongs exclusively to the UnitOfWork.

The persistence spec requires that no repository or service confirms or reverts
transactions on its own; `app/core/uow.py` is the single owner of those calls.
This test scans the application source so a regression fails the suite instead
of waiting for a code review.
"""

from __future__ import annotations

import re
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
APP_DIR = BACKEND_DIR / "app"
UOW_RELATIVE = Path("core") / "uow.py"
DIRECT_TRANSACTION_CALL = re.compile(r"\.(commit|rollback)\s*\(")


def _iter_violations() -> list[str]:
    violations: list[str] = []
    for path in sorted(APP_DIR.rglob("*.py")):
        relative = path.relative_to(APP_DIR)
        if relative == UOW_RELATIVE:
            continue
        for line_number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
            stripped = line.strip()
            if stripped.startswith("#"):
                continue
            if DIRECT_TRANSACTION_CALL.search(line):
                violations.append(f"app/{relative.as_posix()}:{line_number}")
    return violations


def test_no_direct_commit_or_rollback_outside_unit_of_work() -> None:
    violations = _iter_violations()
    assert not violations, (
        "Direct session commit/rollback detected outside the UnitOfWork "
        "(see app/core/uow.py, the single transaction owner):\n  "
        + "\n  ".join(violations)
    )


def test_unit_of_work_still_owns_commit_and_rollback() -> None:
    uow_source = (APP_DIR / UOW_RELATIVE).read_text(encoding="utf-8")
    assert ".commit(" in uow_source, "app/core/uow.py must keep the commit call"
    assert ".rollback(" in uow_source, "app/core/uow.py must keep the rollback call"
