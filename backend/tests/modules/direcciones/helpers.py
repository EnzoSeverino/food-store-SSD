from __future__ import annotations

ADDRESS_PAYLOAD = {
    "calle": "Av. Siempre Viva",
    "numero": "742",
    "piso_departamento": "2B",
    "ciudad": "Springfield",
    "codigo_postal": "1234",
}


def address_payload(**overrides):
    payload = dict(ADDRESS_PAYLOAD)
    payload.update(overrides)
    return payload
