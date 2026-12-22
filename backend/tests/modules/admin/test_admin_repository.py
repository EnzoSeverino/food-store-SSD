from __future__ import annotations

from datetime import datetime, timezone

import pytest

from app.core.uow import UnitOfWork
from tests.modules.admin.helpers import (
    seed_admin_user,
    seed_role,
    set_asignado_por,
    stored_role_assignment,
    stored_roles,
)


def _dt(day: int, hour: int = 12) -> datetime:
    return datetime(2026, 1, day, hour, 0, 0, tzinfo=timezone.utc)


@pytest.mark.asyncio
async def test_listar_paginates_newest_first_and_excludes_soft_deleted(db_session_factory):
    sf = db_session_factory
    ada = await seed_admin_user(
        email="ada@example.com", nombre="Ada", created_at=_dt(1), session_factory=sf
    )
    grace = await seed_admin_user(
        email="grace@example.com", nombre="Grace", created_at=_dt(2, 10), session_factory=sf
    )
    linus = await seed_admin_user(
        email="linus@example.com", nombre="Linus", created_at=_dt(2, 10), session_factory=sf
    )
    await seed_admin_user(
        email="deleted@example.com",
        nombre="Deleted",
        created_at=_dt(3),
        deleted=True,
        session_factory=sf,
    )

    async with UnitOfWork(sf) as uow:
        first_page, first_roles, first_total = await uow.admin_usuarios.listar(skip=0, limit=2)
        second_page, second_roles, second_total = await uow.admin_usuarios.listar(skip=2, limit=2)

    assert first_total == second_total == 3
    assert [user.id for user in first_page] == [linus, grace]
    assert [user.id for user in second_page] == [ada]
    assert set(first_roles) == {linus, grace}
    assert set(second_roles) == {ada}
    assert first_roles[linus] == ["ADMIN"]


@pytest.mark.asyncio
async def test_listar_searches_by_name_and_email_case_insensitively(db_session_factory):
    sf = db_session_factory
    ada = await seed_admin_user(
        email="ada@example.com", nombre="Ada", apellido="Lovelace", roles=("CLIENT",), session_factory=sf
    )
    grace = await seed_admin_user(
        email="grace@example.com", nombre="Grace", apellido="Hopper", roles=("CLIENT",), session_factory=sf
    )

    async with UnitOfWork(sf) as uow:
        by_name, _, total_name = await uow.admin_usuarios.listar(busqueda="ADA")
        by_email, _, total_email = await uow.admin_usuarios.listar(busqueda="grace@")
        by_surname, _, total_surname = await uow.admin_usuarios.listar(busqueda="hopper")
        literal_wildcard, _, total_wildcard = await uow.admin_usuarios.listar(busqueda="%")

    assert [user.id for user in by_name] == [ada]
    assert total_name == 1
    assert [user.id for user in by_email] == [grace]
    assert total_email == 1
    assert [user.id for user in by_surname] == [grace]
    assert total_surname == 1
    assert literal_wildcard == []
    assert total_wildcard == 0


@pytest.mark.asyncio
async def test_listar_filters_by_role_without_duplicates(db_session_factory):
    sf = db_session_factory
    both = await seed_admin_user(
        email="both@example.com", roles=("ADMIN", "STOCK"), session_factory=sf
    )
    stock = await seed_admin_user(email="stock@example.com", roles=("STOCK",), session_factory=sf)
    await seed_admin_user(email="client@example.com", roles=("CLIENT",), session_factory=sf)

    async with UnitOfWork(sf) as uow:
        items, roles, total = await uow.admin_usuarios.listar(rol="STOCK")

    assert {user.id for user in items} == {both, stock}
    assert len(items) == 2
    assert total == 2
    assert roles[both] == ["ADMIN", "STOCK"]
    assert roles[stock] == ["STOCK"]


@pytest.mark.asyncio
async def test_listar_includes_inactive_users_and_excludes_deleted(db_session_factory):
    sf = db_session_factory
    active = await seed_admin_user(email="active@example.com", session_factory=sf)
    inactive = await seed_admin_user(email="inactive@example.com", activo=False, session_factory=sf)
    deleted = await seed_admin_user(email="deleted@example.com", deleted=True, session_factory=sf)

    async with UnitOfWork(sf) as uow:
        items, roles, total = await uow.admin_usuarios.listar()

    ids = [user.id for user in items]
    assert active in ids
    assert inactive in ids
    assert deleted not in ids
    assert total == 2
    assert roles[inactive] == ["ADMIN"]


@pytest.mark.asyncio
async def test_roles_de_usuario_returns_sorted_roles(db_session_factory):
    sf = db_session_factory
    user_id = await seed_admin_user(
        email="roles@example.com", roles=("PEDIDOS", "ADMIN", "CLIENT"), session_factory=sf
    )

    async with UnitOfWork(sf) as uow:
        roles = await uow.admin_usuarios.roles_de_usuario(user_id)

    assert roles == ["ADMIN", "CLIENT", "PEDIDOS"]


@pytest.mark.asyncio
async def test_reemplazar_roles_diffs_and_records_actor_for_new_assignments(db_session_factory):
    sf = db_session_factory
    original_actor = await seed_admin_user(email="original@example.com", session_factory=sf)
    actor = await seed_admin_user(email="actor@example.com", session_factory=sf)
    target = await seed_admin_user(
        email="target@example.com", roles=("CLIENT", "STOCK"), session_factory=sf
    )
    await set_asignado_por(target, "CLIENT", original_actor, session_factory=sf)
    await seed_role("PEDIDOS", session_factory=sf)

    async with UnitOfWork(sf) as uow:
        await uow.admin_usuarios.reemplazar_roles(target, ["CLIENT", "PEDIDOS"], actor_id=actor)

    assert await stored_roles(target, session_factory=sf) == ["CLIENT", "PEDIDOS"]
    preserved = await stored_role_assignment(target, "CLIENT", session_factory=sf)
    assert preserved is not None
    assert preserved.asignado_por_id == original_actor
    new_assignment = await stored_role_assignment(target, "PEDIDOS", session_factory=sf)
    assert new_assignment is not None
    assert new_assignment.asignado_por_id == actor
    removed = await stored_role_assignment(target, "STOCK", session_factory=sf)
    assert removed is None

    async with UnitOfWork(sf) as uow:
        await uow.admin_usuarios.reemplazar_roles(target, ["PEDIDOS", "CLIENT"], actor_id=actor)

    kept = await stored_role_assignment(target, "PEDIDOS", session_factory=sf)
    assert kept is not None
    assert kept.asignado_por_id == actor
    assert await stored_roles(target, session_factory=sf) == ["CLIENT", "PEDIDOS"]


@pytest.mark.asyncio
async def test_active_admin_ids_for_update_only_returns_active_non_deleted_admins(db_session_factory):
    sf = db_session_factory
    active_admin = await seed_admin_user(email="admin1@example.com", roles=("ADMIN",), session_factory=sf)
    both_roles_admin = await seed_admin_user(
        email="admin2@example.com", roles=("STOCK", "ADMIN"), session_factory=sf
    )
    await seed_admin_user(
        email="inactive-admin@example.com", roles=("ADMIN",), activo=False, session_factory=sf
    )
    await seed_admin_user(
        email="deleted-admin@example.com", roles=("ADMIN",), deleted=True, session_factory=sf
    )
    await seed_admin_user(email="stock@example.com", roles=("STOCK",), session_factory=sf)

    async with UnitOfWork(sf) as uow:
        admin_ids = await uow.admin_usuarios.get_active_admin_ids_for_update()

    assert admin_ids == sorted([active_admin, both_roles_admin])
