from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import select

from app.core.uow import UnitOfWork
from app.modules.usuarios.model import Rol, Usuario, UsuarioRol
from tests.support import password_hash_for


async def seed_role(codigo: str = "ADMIN", *, session_factory=None) -> None:
    async with UnitOfWork(session_factory) as uow:
        if await uow.roles.get_by_id(codigo) is None:
            await uow.roles.create(Rol(codigo=codigo, descripcion=codigo))


async def seed_all_roles(*, session_factory=None) -> None:
    for codigo in ("ADMIN", "STOCK", "PEDIDOS", "CLIENT"):
        await seed_role(codigo, session_factory=session_factory)


async def set_asignado_por(
    usuario_id: int,
    rol_codigo: str,
    actor_id: int | None,
    *,
    session_factory=None,
) -> None:
    async with UnitOfWork(session_factory) as uow:
        result = await uow.session.execute(
            select(UsuarioRol).where(
                UsuarioRol.usuario_id == usuario_id,
                UsuarioRol.rol_codigo == rol_codigo,
            )
        )
        row = result.scalars().one()
        row.asignado_por_id = actor_id
        uow.session.add(row)
        await uow.session.flush()


async def seed_admin_user(
    *,
    email: str,
    password: str = "Secret123",
    roles: tuple[str, ...] = ("ADMIN",),
    activo: bool = True,
    deleted: bool = False,
    nombre: str = "Seed",
    apellido: str = "User",
    created_at: datetime | None = None,
    session_factory=None,
) -> int:
    async with UnitOfWork(session_factory) as uow:
        for codigo in roles:
            if await uow.roles.get_by_id(codigo) is None:
                await uow.roles.create(Rol(codigo=codigo, descripcion=codigo))
        user = Usuario(
            nombre=nombre,
            apellido=apellido,
            email=email,
            password_hash=password_hash_for(password),
            activo=activo,
            deleted_at=datetime.now(timezone.utc) if deleted else None,
        )
        if created_at is not None:
            user.created_at = created_at
        created = await uow.usuarios.create(user)
        for codigo in roles:
            await uow.usuarios_roles.create(
                UsuarioRol(usuario_id=created.id, rol_codigo=codigo)
            )
        return created.id


async def stored_user(user_id: int, *, session_factory=None) -> Usuario | None:
    async with UnitOfWork(session_factory) as uow:
        return await uow.usuarios.get_by_id(user_id, incluir_eliminados=True)


async def stored_roles(user_id: int, *, session_factory=None) -> list[str]:
    async with UnitOfWork(session_factory) as uow:
        return await uow.admin_usuarios.roles_de_usuario(user_id)


async def stored_role_assignment(
    usuario_id: int,
    rol_codigo: str,
    *,
    session_factory=None,
) -> UsuarioRol | None:
    async with UnitOfWork(session_factory) as uow:
        result = await uow.session.execute(
            select(UsuarioRol).where(
                UsuarioRol.usuario_id == usuario_id,
                UsuarioRol.rol_codigo == rol_codigo,
            )
        )
        return result.scalars().first()
