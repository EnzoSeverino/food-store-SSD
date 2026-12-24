from __future__ import annotations

import unicodedata
from urllib.parse import urlsplit

import nh3

_CONTROL_EXCEPTIONS = {"\n", "\t", "\r"}
_URL_FORBIDDEN_CHARS = {"<", ">", '"'}


def sanitize_text(value: str) -> str:
    # Remove HTML tags/comments, strip disallowed control chars, and restore
    # literal ampersands without decoding other entities like &lt;/&gt;.
    cleaned = nh3.clean(value, tags=set(), attributes={}, strip_comments=True)
    filtered = "".join(
        ch
        for ch in cleaned
        if ch in _CONTROL_EXCEPTIONS or unicodedata.category(ch) not in {"Cc", "Cf"}
    )
    return filtered.replace("&amp;", "&")


def sanitize_optional_text(value: str | None) -> str | None:
    if value is None:
        return None
    return sanitize_text(value)


def validate_http_url(value: str, *, max_length: int = 500) -> str:
    """Validate an absolute http/https URL without HTML-entitizing query params."""
    cleaned = value.strip()
    if not cleaned:
        raise ValueError("URL is required.")
    if len(cleaned) > max_length:
        raise ValueError(f"URL must be at most {max_length} characters.")
    for ch in cleaned:
        if ch.isspace() or ch in _URL_FORBIDDEN_CHARS or unicodedata.category(ch) in {"Cc", "Cf"}:
            raise ValueError("URL contains invalid characters.")
    parsed = urlsplit(cleaned)
    if parsed.scheme.lower() not in {"http", "https"} or not parsed.netloc:
        raise ValueError("URL must use http or https scheme with a valid host.")
    return cleaned
