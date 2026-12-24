from __future__ import annotations

import uuid

import pytest

from tests.modules.auth.conftest import make_client
from tests.modules.auth.helpers import seed_user
from tests.modules.direcciones.conftest import DIRECCIONES_BASE, auth_headers
from tests.modules.direcciones.helpers import address_payload


def _email(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}@example.com"


@pytest.mark.asyncio
async def test_openapi_exposes_direcciones_routes(direcciones_app):
    async with make_client(direcciones_app) as client:
        response = await client.get("/openapi.json")

    assert response.status_code == 200
    paths = response.json()["paths"]
    assert "/api/v1/direcciones" in paths
    assert "get" in paths["/api/v1/direcciones"]
    assert "post" in paths["/api/v1/direcciones"]
    assert "/api/v1/direcciones/{direccion_id}" in paths
    assert "put" in paths["/api/v1/direcciones/{direccion_id}"]
    assert "delete" in paths["/api/v1/direcciones/{direccion_id}"]
    assert "/api/v1/direcciones/{direccion_id}/principal" in paths
    assert "patch" in paths["/api/v1/direcciones/{direccion_id}/principal"]


@pytest.mark.asyncio
async def test_list_addresses_requires_auth(client):
    response = await client.get(DIRECCIONES_BASE)
    assert response.status_code == 401


@pytest.mark.asyncio
async def test_create_list_update_delete_address_flow(client):
    email = _email("flow")
    user_id = await seed_user(email=email)

    create = await client.post(DIRECCIONES_BASE, headers=auth_headers(user_id, email), json=address_payload())
    assert create.status_code == 201
    created = create.json()
    assert created["es_principal"] is True
    assert created["calle"] == "Av. Siempre Viva"
    assert "usuario_id" not in created

    listed = await client.get(DIRECCIONES_BASE, headers=auth_headers(user_id, email))
    assert listed.status_code == 200
    items = listed.json()
    assert len(items) == 1
    assert items[0]["id"] == created["id"]

    update = await client.put(
        f"{DIRECCIONES_BASE}/{created['id']}",
        headers=auth_headers(user_id, email),
        json=address_payload(calle="Calle Nueva", piso_departamento=None),
    )
    assert update.status_code == 200
    assert update.json()["calle"] == "Calle Nueva"
    assert update.json()["piso_departamento"] is None

    delete = await client.delete(f"{DIRECCIONES_BASE}/{created['id']}", headers=auth_headers(user_id, email))
    assert delete.status_code == 204

    listed_after = await client.get(DIRECCIONES_BASE, headers=auth_headers(user_id, email))
    assert listed_after.status_code == 200
    assert listed_after.json() == []


@pytest.mark.asyncio
async def test_list_returns_only_own_addresses(client):
    owner_email = _email("owner")
    other_email = _email("other")
    owner_id = await seed_user(email=owner_email)
    other_id = await seed_user(email=other_email)

    await client.post(DIRECCIONES_BASE, headers=auth_headers(owner_id, owner_email), json=address_payload(calle="Mia"))
    await client.post(DIRECCIONES_BASE, headers=auth_headers(other_id, other_email), json=address_payload(calle="Ajena"))

    owner_list = await client.get(DIRECCIONES_BASE, headers=auth_headers(owner_id, owner_email))
    other_list = await client.get(DIRECCIONES_BASE, headers=auth_headers(other_id, other_email))

    assert owner_list.status_code == 200
    assert [a["calle"] for a in owner_list.json()] == ["Mia"]
    assert [a["calle"] for a in other_list.json()] == ["Ajena"]


@pytest.mark.asyncio
async def test_foreign_address_returns_404_and_does_not_leak(client):
    owner_email = _email("owner2")
    other_email = _email("other2")
    owner_id = await seed_user(email=owner_email)
    other_id = await seed_user(email=other_email)

    created = (await client.post(DIRECCIONES_BASE, headers=auth_headers(owner_id, owner_email), json=address_payload())).json()

    for method, url, kwargs in [
        ("put", f"{DIRECCIONES_BASE}/{created['id']}", {"json": address_payload(calle="Hack")}),
        ("delete", f"{DIRECCIONES_BASE}/{created['id']}", {}),
        ("patch", f"{DIRECCIONES_BASE}/{created['id']}/principal", {}),
    ]:
        resp = await getattr(client, method)(url, headers=auth_headers(other_id, other_email), **kwargs)
        assert resp.status_code == 404

    owner_list = (await client.get(DIRECCIONES_BASE, headers=auth_headers(owner_id, owner_email))).json()
    assert owner_list[0]["calle"] == "Av. Siempre Viva"


@pytest.mark.asyncio
async def test_set_principal_switches_and_is_idempotent(client):
    email = _email("principal")
    user_id = await seed_user(email=email)

    first = (await client.post(DIRECCIONES_BASE, headers=auth_headers(user_id, email), json=address_payload(calle="Uno"))).json()
    second = (await client.post(DIRECCIONES_BASE, headers=auth_headers(user_id, email), json=address_payload(calle="Dos"))).json()

    assert first["es_principal"] is True
    assert second["es_principal"] is False

    make_principal = await client.patch(f"{DIRECCIONES_BASE}/{second['id']}/principal", headers=auth_headers(user_id, email))
    assert make_principal.status_code == 200
    assert make_principal.json()["es_principal"] is True

    listed = (await client.get(DIRECCIONES_BASE, headers=auth_headers(user_id, email))).json()
    by_id = {a["id"]: a for a in listed}
    assert by_id[first["id"]]["es_principal"] is False
    assert by_id[second["id"]]["es_principal"] is True

    again = await client.patch(f"{DIRECCIONES_BASE}/{second['id']}/principal", headers=auth_headers(user_id, email))
    assert again.status_code == 200
    listed2 = (await client.get(DIRECCIONES_BASE, headers=auth_headers(user_id, email))).json()
    assert sum(1 for a in listed2 if a["es_principal"]) == 1
    assert next(a for a in listed2 if a["id"] == second["id"])["es_principal"] is True


@pytest.mark.asyncio
async def test_delete_principal_reassigns_deterministically(client):
    email = _email("reassign")
    user_id = await seed_user(email=email)

    first = (await client.post(DIRECCIONES_BASE, headers=auth_headers(user_id, email), json=address_payload(calle="Primera"))).json()
    second = (await client.post(DIRECCIONES_BASE, headers=auth_headers(user_id, email), json=address_payload(calle="Segunda"))).json()
    third = (await client.post(DIRECCIONES_BASE, headers=auth_headers(user_id, email), json=address_payload(calle="Tercera"))).json()

    # first is principal; deleting it should make the most recently updated remaining principal.
    # touch second so it becomes most recently updated
    await client.put(f"{DIRECCIONES_BASE}/{second['id']}", headers=auth_headers(user_id, email), json=address_payload(calle="Segunda actualizada"))

    resp = await client.delete(f"{DIRECCIONES_BASE}/{first['id']}", headers=auth_headers(user_id, email))
    assert resp.status_code == 204

    listed = (await client.get(DIRECCIONES_BASE, headers=auth_headers(user_id, email))).json()
    assert len(listed) == 2
    principals = [a for a in listed if a["es_principal"]]
    assert len(principals) == 1
    assert principals[0]["id"] == second["id"]


@pytest.mark.asyncio
async def test_create_rejects_invalid_payload_and_ignores_client_user_id(client):
    email = _email("invalid")
    user_id = await seed_user(email=email)

    missing = await client.post(
        DIRECCIONES_BASE,
        headers=auth_headers(user_id, email),
        json={"calle": "Calle", "numero": "1"},
    )
    assert missing.status_code == 400
    body = missing.json()
    fields = {e["field"] for e in body.get("errors", [])}
    assert "body.ciudad" in fields
    assert "body.codigo_postal" in fields

    extra = await client.post(
        DIRECCIONES_BASE,
        headers=auth_headers(user_id, email),
        json={**address_payload(), "usuario_id": 999},
    )
    assert extra.status_code == 400
    body = extra.json()
    fields = {e["field"] for e in body.get("errors", [])}
    assert "body.usuario_id" in fields


@pytest.mark.asyncio
async def test_concurrent_first_addresses_both_succeed_with_single_principal(client):
    import asyncio

    email = _email("concurrent")
    user_id = await seed_user(email=email)
    headers = auth_headers(user_id, email)

    r1, r2 = await asyncio.gather(
        client.post(DIRECCIONES_BASE, headers=headers, json=address_payload(calle="Uno")),
        client.post(DIRECCIONES_BASE, headers=headers, json=address_payload(calle="Dos")),
    )

    assert sorted([r1.status_code, r2.status_code]) == [201, 201]
    listed = (await client.get(DIRECCIONES_BASE, headers=headers)).json()
    assert len(listed) == 2
    assert sum(1 for a in listed if a["es_principal"]) == 1


@pytest.mark.asyncio
async def test_concurrent_set_principal_and_delete_never_500(client):
    import asyncio

    email = _email("race-del")
    user_id = await seed_user(email=email)
    headers = auth_headers(user_id, email)

    first = (await client.post(DIRECCIONES_BASE, headers=headers, json=address_payload(calle="Uno"))).json()
    second = (await client.post(DIRECCIONES_BASE, headers=headers, json=address_payload(calle="Dos"))).json()

    r_del, r_prin = await asyncio.gather(
        client.delete(f"{DIRECCIONES_BASE}/{second['id']}", headers=headers),
        client.patch(f"{DIRECCIONES_BASE}/{second['id']}/principal", headers=headers),
    )

    assert r_del.status_code == 204
    assert r_prin.status_code in {200, 404}
    listed = (await client.get(DIRECCIONES_BASE, headers=headers)).json()
    assert len(listed) == 1
    assert listed[0]["id"] == first["id"]


@pytest.mark.asyncio
async def test_direccion_id_over_int64_returns_400(client):
    email = _email("bigid")
    user_id = await seed_user(email=email)
    resp = await client.delete(
        f"{DIRECCIONES_BASE}/9223372036854775808",
        headers=auth_headers(user_id, email),
    )
    assert resp.status_code == 400
