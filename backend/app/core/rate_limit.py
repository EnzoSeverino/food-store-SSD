from __future__ import annotations

import ipaddress
import os
from typing import TYPE_CHECKING

from fastapi import Request
from limits.storage import storage_from_string
from limits.strategies import FixedWindowRateLimiter
from slowapi import Limiter
from slowapi.util import get_remote_address
from slowapi.wrappers import LimitGroup

from app.core.config import get_settings

if TYPE_CHECKING:
    from app.core.config import Settings

IPNetwork = ipaddress.IPv4Network | ipaddress.IPv6Network


def _parse_ip(raw: str) -> ipaddress.IPv4Address | ipaddress.IPv6Address | None:
    try:
        return ipaddress.ip_address(raw.strip())
    except ValueError:
        return None


def _trusted_networks() -> tuple[IPNetwork, ...]:
    try:
        raw_proxies = get_settings().TRUSTED_PROXIES
    except Exception:
        return ()
    networks: list[IPNetwork] = []
    for entry in raw_proxies:
        cleaned = entry.strip()
        if not cleaned:
            continue
        try:
            networks.append(ipaddress.ip_network(cleaned, strict=False))
        except ValueError:
            continue
    return tuple(networks)


def _is_trusted(ip_obj: ipaddress.IPv4Address | ipaddress.IPv6Address, trusted: tuple[IPNetwork, ...]) -> bool:
    return any(ip_obj in network for network in trusted)


def get_client_ip(request: Request) -> str:
    """Resolve client IP, trusting X-Forwarded-For only from configured proxies."""
    peer_raw = get_remote_address(request)
    if not peer_raw:
        return "127.0.0.1"
    trusted = _trusted_networks()
    if not trusted:
        return peer_raw
    peer_ip = _parse_ip(peer_raw)
    if peer_ip is None or not _is_trusted(peer_ip, trusted):
        return peer_raw

    forwarded = request.headers.get("x-forwarded-for", "")
    if not forwarded:
        return peer_raw

    valid_ips: list[ipaddress.IPv4Address | ipaddress.IPv6Address] = []
    for part in forwarded.split(","):
        parsed = _parse_ip(part)
        if parsed is not None:
            valid_ips.append(parsed)
    if not valid_ips:
        return peer_raw

    # Walk right-to-left so spoofed leftmost entries cannot bypass rate limits.
    for candidate in reversed(valid_ips):
        if not _is_trusted(candidate, trusted):
            return str(candidate)
    return str(valid_ips[0])


def _build_default_limits(raw_default: str) -> list[LimitGroup]:
    cleaned = raw_default.strip()
    if not cleaned:
        return []
    return [LimitGroup(cleaned, get_client_ip, None, False, None, None, None, 1, False)]


_initial_default = os.getenv("RATE_LIMIT_DEFAULT", "200/minute").strip()
limiter = Limiter(
    key_func=get_client_ip,
    storage_uri=os.getenv("RATE_LIMIT_STORAGE_URI", "memory://"),
    default_limits=[_initial_default] if _initial_default else [],
)


def configure_limiter(settings: Settings) -> None:
    """Sync limiter default limits and storage URI from Settings."""
    limiter._default_limits = _build_default_limits(settings.RATE_LIMIT_DEFAULT)
    target_uri = settings.RATE_LIMIT_STORAGE_URI.strip() or "memory://"
    if getattr(limiter, "_storage_uri", None) != target_uri:
        storage = storage_from_string(target_uri, **getattr(limiter, "_storage_options", {}))
        limiter._storage_uri = target_uri
        limiter._storage = storage
        limiter._limiter = FixedWindowRateLimiter(storage)
