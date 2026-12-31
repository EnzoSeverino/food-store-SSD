from __future__ import annotations

from decimal import Decimal

from app.shared.money import money, serialize_money


def test_money_rounds_half_up_to_two_decimals() -> None:
    assert money(Decimal("10.005")) == Decimal("10.01")
    assert money(Decimal("10.004")) == Decimal("10.00")
    assert money(Decimal("7")) == Decimal("7.00")


def test_serialize_money_returns_float() -> None:
    result = serialize_money(Decimal("123.455"))
    assert isinstance(result, float)
    assert result == 123.46
