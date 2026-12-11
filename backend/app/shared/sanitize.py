from __future__ import annotations

import re
import unicodedata

import nh3

_CONTROL_EXCEPTIONS = {"\n", "\t", "\r"}


def sanitize_text(value: str) -> str:
    # Remove HTML tags/comments and then strip disallowed control chars.
    cleaned = nh3.clean(value, tags=set(), attributes={}, strip_comments=True)
    return "".join(
        ch
        for ch in cleaned
        if ch in _CONTROL_EXCEPTIONS or unicodedata.category(ch) not in {"Cc", "Cf"}
    )


def sanitize_optional_text(value: str | None) -> str | None:
    if value is None:
        return None
    return sanitize_text(value)
