from __future__ import annotations

import uuid

import pytest

from app.core.security import hash_password
from app.core.uow import UnitOfWork
from app.modules.direcciones.schemas import AddressCreateRequest, AddressUpdateRequest
from app.modules.direcciones.service import (
    create_address,
    delete_address,
    list_addresses,
    set_principal_address,
    update_address,
)
from app.modules.usuarios.model import Rol, Usuario, UsuarioRol
from app.shared.errors import NotFoundError
from tests.modules.direcciones.helpers import address_payload


def _email(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}@example.com"


async def _seed_user(db_session_factory, *, email: str, roles: tuple[str, ...] = ("CLIENT",)) -> int:
    async with UnitOfWork(db_session_factory) as uow:
        for codigo in roles:
            if await uow.roles.get_by_id(codigo) is None:
                await uow.roles.create(Rol(codigo=codigo, descripcion=codigo))
        user = await uow.usuarios.create(
            Usuario(nombre="Seed", apellido="User", email=email, password_hash=hash_password("Secret123"))
        )
        for codigo in roles:
            await uow.usuarios_roles.create(UsuarioRol(usuario_id=user.id, rol_codigo=codigo))
        return user.id


@pytest.mark.asyncio
async def test_create_first_address_becomes_default(db_session_factory):
    user_id = await _seed_user(db_session_factory, email=_email("addr1"))
    async with UnitOfWork(db_session_factory) as uow:
        created = await create_address(uow, usuario_id=user_id, data=AddressCreateRequest(**address_payload()))

    assert created["es_principal"] is True
    assert created["calle"] == "Av. Siempre Viva"

    async with UnitOfWork(db_session_factory) as uow:
        listed = await list_addresses(uow, usuario_id=user_id)
    assert len(listed) == 1
    assert listed[0]["es_principal"] is True


@pytest.mark.asyncio
async def test_create_additional_address_keeps_existing_default(db_session_factory):
    user_id = await _seed_user(db_session_factory, email=_email("addr2"))
    async with UnitOfWork(db_session_factory) as uow:
        first = await create_address(uow, usuario_id=user_id, data=AddressCreateRequest(**address_payload(calle="Calle 1")))

    async with UnitOfWork(db_session_factory) as uow:
        second = await create_address(
            uow,
            usuario_id=user_id,
            data=AddressCreateRequest(**address_payload(calle="Calle 2", piso_departamento=None)),
        )

    assert first["es_principal"] is True
    assert second["es_principal"] is False
    assert second["piso_departamento"] is None

    async with UnitOfWork(db_session_factory) as uow:
        listed = await list_addresses(uow, usuario_id=user_id)
    assert len(listed) == 2
    defaults = [a for a in listed if a["es_principal"]]
    assert [a["id"] for a in defaults] == [first["id"]]


@pytest.mark.asyncio
async def test_non_owned_lookup_returns_not_found(db_session_factory):
    owner_id = await _seed_user(db_session_factory, email=_email("owner"))
    other_id = await _seed_user(db_session_factory, email=_email("other"))

    async with UnitOfWork(db_session_factory) as uow:
        created = await create_address(uow, usuario_id=owner_id, data=AddressCreateRequest(**address_payload()))

    async with UnitOfWork(db_session_factory) as uow:
        with pytest.raises(NotFoundError):
            await update_address(
                uow,
                usuario_id=other_id,
                direccion_id=created["id"],
                data=AddressUpdateRequest(**address_payload(calle="Robada")),
            )

    async with UnitOfWork(db_session_factory) as uow:
        with pytest.raises(NotFoundError):
            await delete_address(uow, usuario_id=other_id, direccion_id=created["id"])

    async with UnitOfWork(db_session_factory) as uow:
        with pytest.raises(NotFoundError):
            await set_principal_address(uow, usuario_id=other_id, direccion_id=created["id"])

    async with UnitOfWork(db_session_factory) as uow:
        listed = await list_addresses(uow, usuario_id=owner_id)
    assert listed[0]["calle"] == "Av. Siempre Viva"
