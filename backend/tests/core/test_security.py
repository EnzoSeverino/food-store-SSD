import pytest

from app.core.security import hash_password, verify_password
from app.shared.schemas import PasswordSchema


def test_hash_length_and_verifies():
    hashed = hash_password("Admin1234!")
    assert len(hashed) == 60
    assert verify_password("Admin1234!", hashed) is True


def test_wrong_password_fails():
    hashed = hash_password("Admin1234!")
    assert verify_password("wrong", hashed) is False


def test_two_hashes_differ():
    p = "same-password"
    assert hash_password(p) != hash_password(p)


def test_72_bytes_ok_73_rejected():
    ok = "a" * 72
    hashed = hash_password(ok)
    assert verify_password(ok, hashed) is True

    bad = "a" * 73
    with pytest.raises(Exception):
        PasswordSchema.validate_password_bytes(bad)


def test_verify_returns_false_on_corrupt_hash():
    assert verify_password("whatever", "not-a-bcrypt-hash") is False


def test_hash_password_uses_the_configured_bcrypt_cost():
    hashed = hash_password("Admin1234!")

    assert hashed.startswith("$2b$04$")
