import pytest
from sqlalchemy import select

from app.core.uow import UnitOfWork
from app.modules.usuarios.model import Rol, Usuario, UsuarioRol


@pytest.mark.asyncio
async def test_repository_soft_delete_and_list(db_session_factory):
    async with UnitOfWork(db_session_factory) as uow:
        u = Usuario(nombre="A", apellido="B", email="soft@example.com", password_hash="x" * 60)
        await uow.usuarios.create(u)
        uid = u.id
        await uow.usuarios.soft_delete(u)

    async with UnitOfWork(db_session_factory) as uow:
        assert await uow.usuarios.get_by_id(uid) is None
        assert await uow.usuarios.list_all() == []
        all_rows = await uow.usuarios.list_all(incluir_eliminados=True)
        assert len(all_rows) == 1
        assert all_rows[0].id == uid


@pytest.mark.asyncio
async def test_paginate_reports_filtered_total(db_session_factory):
    async with UnitOfWork(db_session_factory) as uow:
        for i in range(3):
            await uow.usuarios.create(
                Usuario(nombre="N", apellido="A", email=f"u{i}@example.com", password_hash="x" * 60)
            )
        # soft delete one
        user = await uow.usuarios.get_by_id(1)
        assert user is not None
        await uow.usuarios.soft_delete(user)

    async with UnitOfWork(db_session_factory) as uow:
        page = await uow.usuarios.paginate(skip=0, limit=10)
        assert page.total == 2
        assert len(page.items) == 2
        assert page.skip == 0
        assert page.limit == 10

        page2 = await uow.usuarios.paginate(skip=0, limit=10, incluir_eliminados=True)
        assert page2.total == 3


@pytest.mark.asyncio
async def test_uow_commits_on_success(db_session_factory):
    async with UnitOfWork(db_session_factory) as uow:
        await uow.roles.create(Rol(codigo="ADMIN", descripcion="Admin"))

    async with UnitOfWork(db_session_factory) as uow:
        role = await uow.roles.get_by_id("ADMIN")
        assert role is not None
        assert role.codigo == "ADMIN"


@pytest.mark.asyncio
async def test_uow_rolls_back_on_exception(db_session_factory):
    class Boom(Exception):
        pass

    with pytest.raises(Boom):
        async with UnitOfWork(db_session_factory) as uow:
            await uow.roles.create(Rol(codigo="STOCK", descripcion="Stock"))
            raise Boom()

    async with UnitOfWork(db_session_factory) as uow:
        # roles has codigo PK, get_by_id assumes .id; use list
        roles = await uow.roles.list_all()
        assert roles == []


@pytest.mark.asyncio
async def test_atomicity_end_to_end_user_and_role_assignment(db_session_factory):
    async with UnitOfWork(db_session_factory) as uow:
        await uow.roles.create(Rol(codigo="CLIENT", descripcion="Client"))

    class Boom(Exception):
        pass

    with pytest.raises(Boom):
        async with UnitOfWork(db_session_factory) as uow:
            user = await uow.usuarios.create(
                Usuario(nombre="A", apellido="B", email="atomic@example.com", password_hash="x" * 60)
            )
            # create assignment then fail
            await uow.usuarios_roles.create(UsuarioRol(usuario_id=user.id, rol_codigo="CLIENT"))
            raise Boom()

    async with UnitOfWork(db_session_factory) as uow:
        users = await uow.usuarios.list_all()
        roles = await uow.usuarios_roles.list_all()
        assert users == []
        assert roles == []


@pytest.mark.asyncio
async def test_two_consecutive_tests_do_not_see_previous_data(db_session_factory):
    # This test relies on clean_tables autouse fixture; it should see empty.
    async with UnitOfWork(db_session_factory) as uow:
        assert await uow.usuarios.list_all() == []
        assert await uow.roles.list_all() == []
