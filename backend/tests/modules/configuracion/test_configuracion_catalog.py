from __future__ import annotations

import pytest

from app.modules.configuracion.catalog import (
    CONFIG_CATALOG,
    CONFIG_KEYS,
    DECIMAL_ERROR,
    TEXT_EMPTY_ERROR,
    TEXT_TOO_LONG_ERROR,
    normalize_config_value,
    normalize_decimal,
    normalize_text,
)


def test_catalog_defaults_and_types():
    assert CONFIG_CATALOG["costo_envio"].tipo == "decimal"
    assert CONFIG_CATALOG["costo_envio"].default == "50.00"
    assert CONFIG_CATALOG["horario_atencion"].tipo == "texto"
    assert CONFIG_CATALOG["horario_atencion"].default == "Lunes a domingo de 09:00 a 23:00"
    assert CONFIG_CATALOG["mensaje_sistema"].tipo == "texto"
    assert CONFIG_CATALOG["mensaje_sistema"].default == "Bienvenido a Food Store"
    assert CONFIG_CATALOG["zona_entrega"].tipo == "texto"
    assert CONFIG_CATALOG["zona_entrega"].default == "Ciudad Autónoma de Buenos Aires"

    for clave, entry in CONFIG_CATALOG.items():
        assert entry.clave == clave
        assert entry.descripcion
        assert normalize_config_value(clave, entry.default) == entry.default


def test_catalog_is_ordered_by_clave():
    assert CONFIG_KEYS == (
        "costo_envio",
        "horario_atencion",
        "mensaje_sistema",
        "zona_entrega",
    )
    assert list(CONFIG_CATALOG) == sorted(CONFIG_CATALOG)


@pytest.mark.parametrize(
    "raw, expected",
    [
        ("60", "60.00"),
        ("60.5", "60.50"),
        ("60.50", "60.50"),
        ("0", "0.00"),
        ("0.01", "0.01"),
        ("99999999.99", "99999999.99"),
        (" 75.25 ", "75.25"),
        ("007.5", "7.50"),
    ],
)
def test_decimal_normalization(raw, expected):
    assert normalize_decimal(raw) == expected
    assert normalize_config_value("costo_envio", raw) == expected


@pytest.mark.parametrize(
    "raw",
    [
        "-1",
        "-0.01",
        "1.234",
        "3.14159",
        "abc",
        "",
        "   ",
        "100000000",
        "100000000.00",
        "99999999.999",
        "1e3",
        "1,50",
        ".5",
        "5.",
        "50.0.0",
        "+50",
    ],
)
def test_decimal_rejection(raw):
    with pytest.raises(ValueError) as exc_info:
        normalize_decimal(raw)

    assert str(exc_info.value) == DECIMAL_ERROR


def test_text_normalization_trims_and_accepts_boundaries():
    assert normalize_text("  Hola mundo  ") == "Hola mundo"
    assert normalize_config_value("mensaje_sistema", "  Bienvenido  ") == "Bienvenido"
    limit = "a" * 200
    assert normalize_text(limit) == limit
    assert normalize_text(f"  {limit}  ") == limit


@pytest.mark.parametrize("raw", ["", "   ", "\t\n"])
def test_text_rejects_empty_or_whitespace(raw):
    with pytest.raises(ValueError) as exc_info:
        normalize_text(raw)

    assert str(exc_info.value) == TEXT_EMPTY_ERROR


def test_text_rejects_more_than_200_characters():
    with pytest.raises(ValueError) as exc_info:
        normalize_text(f"  {'a' * 201}  ")

    assert str(exc_info.value) == TEXT_TOO_LONG_ERROR


def test_normalize_config_value_unknown_key_raises():
    with pytest.raises(KeyError):
        normalize_config_value("desconocida", "valor")
