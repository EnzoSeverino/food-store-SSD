from __future__ import annotations

import pytest

from app.modules.pedidos.fsm import (
    ROLES_POR_TRANSICION,
    TRANSICION_SISTEMA,
    TRANSICIONES,
    es_terminal,
    es_transicion_valida,
    roles_permitidos,
)

ALL_STATES = {"PENDIENTE", "CONFIRMADO", "EN_PREP", "EN_CAMINO", "ENTREGADO", "CANCELADO"}


def test_transition_map_matches_the_business_rules():
    assert set(TRANSICIONES) == ALL_STATES
    assert TRANSICIONES["PENDIENTE"] == {"CONFIRMADO", "CANCELADO"}
    assert TRANSICIONES["CONFIRMADO"] == {"EN_PREP", "CANCELADO"}
    assert TRANSICIONES["EN_PREP"] == {"EN_CAMINO", "CANCELADO"}
    assert TRANSICIONES["EN_CAMINO"] == {"ENTREGADO"}
    assert TRANSICIONES["ENTREGADO"] == set()
    assert TRANSICIONES["CANCELADO"] == set()


def test_system_transition_is_only_pending_to_confirmed():
    assert TRANSICION_SISTEMA == ("PENDIENTE", "CONFIRMADO")
    assert es_transicion_valida(*TRANSICION_SISTEMA)


@pytest.mark.parametrize("estado", ["ENTREGADO", "CANCELADO"])
def test_terminal_states_have_no_outgoing_transitions(estado):
    assert es_terminal(estado)
    for target in ALL_STATES:
        assert not es_transicion_valida(estado, target)


@pytest.mark.parametrize("estado", ["PENDIENTE", "CONFIRMADO", "EN_PREP", "EN_CAMINO"])
def test_non_terminal_states_are_not_terminal(estado):
    assert not es_terminal(estado)


def test_unknown_state_is_not_terminal_and_allows_nothing():
    assert not es_terminal("DESCONOCIDO")
    assert not es_transicion_valida("DESCONOCIDO", "CONFIRMADO")
    assert not es_transicion_valida("PENDIENTE", "DESCONOCIDO")


def test_valid_and_invalid_transitions():
    for actual, destino in [
        ("PENDIENTE", "CONFIRMADO"),
        ("PENDIENTE", "CANCELADO"),
        ("CONFIRMADO", "EN_PREP"),
        ("CONFIRMADO", "CANCELADO"),
        ("EN_PREP", "EN_CAMINO"),
        ("EN_PREP", "CANCELADO"),
        ("EN_CAMINO", "ENTREGADO"),
    ]:
        assert es_transicion_valida(actual, destino)

    for actual, destino in [
        ("PENDIENTE", "EN_PREP"),
        ("PENDIENTE", "EN_CAMINO"),
        ("PENDIENTE", "ENTREGADO"),
        ("CONFIRMADO", "EN_CAMINO"),
        ("CONFIRMADO", "ENTREGADO"),
        ("EN_PREP", "ENTREGADO"),
        ("EN_CAMINO", "CANCELADO"),
        ("EN_CAMINO", "PENDIENTE"),
        ("CONFIRMADO", "CONFIRMADO"),
    ]:
        assert not es_transicion_valida(actual, destino)


def test_role_matrix():
    assert roles_permitidos("PENDIENTE", "CANCELADO") == {"CLIENT", "PEDIDOS", "ADMIN"}
    assert roles_permitidos("CONFIRMADO", "EN_PREP") == {"PEDIDOS", "ADMIN"}
    assert roles_permitidos("CONFIRMADO", "CANCELADO") == {"PEDIDOS", "ADMIN"}
    assert roles_permitidos("EN_PREP", "EN_CAMINO") == {"PEDIDOS", "ADMIN"}
    assert roles_permitidos("EN_PREP", "CANCELADO") == {"ADMIN"}
    assert roles_permitidos("EN_CAMINO", "ENTREGADO") == {"PEDIDOS", "ADMIN"}

    assert "CLIENT" not in roles_permitidos("CONFIRMADO", "EN_PREP")
    assert "PEDIDOS" not in roles_permitidos("EN_PREP", "CANCELADO")
    assert "STOCK" not in roles_permitidos("PENDIENTE", "CANCELADO")


def test_role_matrix_has_no_entry_for_manual_confirmation_or_invalid_transitions():
    assert ("PENDIENTE", "CONFIRMADO") not in ROLES_POR_TRANSICION
    assert roles_permitidos("PENDIENTE", "CONFIRMADO") == frozenset()
    assert roles_permitidos("PENDIENTE", "CONFIRMADO", forma_pago_codigo="MERCADOPAGO") == frozenset()
    assert roles_permitidos("PENDIENTE", "CONFIRMADO", forma_pago_codigo="EFECTIVO") == {"PEDIDOS", "ADMIN"}
    assert roles_permitidos("PENDIENTE", "CONFIRMADO", forma_pago_codigo="TRANSFERENCIA") == {"PEDIDOS", "ADMIN"}
    assert roles_permitidos("ENTREGADO", "CANCELADO") == frozenset()
    assert roles_permitidos("PENDIENTE", "EN_PREP") == frozenset()


def test_role_matrix_covers_every_manual_transition_in_the_map():
    expected_pairs = {
        (actual, nuevo)
        for actual, targets in TRANSICIONES.items()
        for nuevo in targets
        if (actual, nuevo) != TRANSICION_SISTEMA
    }
    assert set(ROLES_POR_TRANSICION) == expected_pairs
