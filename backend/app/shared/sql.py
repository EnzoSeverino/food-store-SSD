from __future__ import annotations


def escape_like_term(term: str) -> str:
    """Escape LIKE wildcard characters so the search term is matched literally."""
    return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
