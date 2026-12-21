"""Pure order state-machine policy: transition map and role matrix.

No database or framework imports so both the router tests and future changes
(such as payment confirmation) can reuse the policy directly.
"""

from __future__ import annotations

from collections.abc import Mapping

TRANSICIONES: dict[str, frozenset[str]] = {
    "PENDIENTE": frozenset({"CONFIRMADO", "CANCELADO"}),
    "CONFIRMADO": frozenset({"EN_PREP", "CANCELADO"}),
    "EN_PREP": frozenset({"EN_CAMINO", "CANCELADO"}),
    "EN_CAMINO": frozenset({"ENTREGADO"}),
    "ENTREGADO": frozenset(),
    "CANCELADO": frozenset(),
}

TRANSICION_SISTEMA: tuple[str, str] = ("PENDIENTE", "CONFIRMADO")

ROLES_POR_TRANSICION: Mapping[tuple[str, str], frozenset[str]] = {
    ("PENDIENTE", "CANCELADO"): frozenset({"CLIENT", "PEDIDOS", "ADMIN"}),
    ("CONFIRMADO", "EN_PREP"): frozenset({"PEDIDOS", "ADMIN"}),
    ("CONFIRMADO", "CANCELADO"): frozenset({"PEDIDOS", "ADMIN"}),
    ("EN_PREP", "EN_CAMINO"): frozenset({"PEDIDOS", "ADMIN"}),
    ("EN_PREP", "CANCELADO"): frozenset({"ADMIN"}),
    ("EN_CAMINO", "ENTREGADO"): frozenset({"PEDIDOS", "ADMIN"}),
}


def es_terminal(estado: str) -> bool:
    """True only for known states with no outgoing transitions."""
    return estado in TRANSICIONES and not TRANSICIONES[estado]


def es_transicion_valida(actual: str, nuevo: str) -> bool:
    """Membership check against the transition map (includes terminal states)."""
    return nuevo in TRANSICIONES.get(actual, frozenset())


def roles_permitidos(actual: str, nuevo: str) -> frozenset[str]:
    """Roles allowed to perform the transition; empty when the transition is invalid."""
    return ROLES_POR_TRANSICION.get((actual, nuevo), frozenset())
