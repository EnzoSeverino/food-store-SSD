"""Shared test data helpers."""

from __future__ import annotations

from app.core.security import hash_password

TEST_PASSWORD = "Secret123"
TEST_ADMIN_PASSWORD = "Admin1234!"

# Precomputed bcrypt hashes (cost 4) for the fixed test passwords so seeding
# users does not pay bcrypt hashing on every test. Production keeps cost 12.
TEST_PASSWORD_HASH = "$2b$04$sO4UotHx4RLPipUPJ.nYSeuu4rqPukH9ZgSEfi/py34p2NbS3KOqG"
TEST_ADMIN_PASSWORD_HASH = "$2b$04$2Vd1h6egvCOydz0kv3V9ceN.5g3q2SxiahL6UrE80ROSOAbLca0Am"

_PRECOMPUTED_HASHES = {
    TEST_PASSWORD: TEST_PASSWORD_HASH,
    TEST_ADMIN_PASSWORD: TEST_ADMIN_PASSWORD_HASH,
}


def password_hash_for(password: str) -> str:
    precomputed = _PRECOMPUTED_HASHES.get(password)
    if precomputed is not None:
        return precomputed
    return hash_password(password)
