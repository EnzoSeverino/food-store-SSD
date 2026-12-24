from __future__ import annotations

from app.core.uow import UnitOfWork
from app.modules.usuarios.model import Rol, Usuario, UsuarioRol
from tests.support import password_hash_for


async def seed_role(codigo: str = "CLIENT") -> None:
    async with UnitOfWork() as uow:
        if await uow.roles.get_by_id(codigo) is None:
            await uow.roles.create(Rol(codigo=codigo, descripcion=codigo))


async def seed_user(
    *,
    email: str,
    password: str = "Secret123",
    roles: tuple[str, ...] = ("CLIENT",),
) -> int:
    async with UnitOfWork() as uow:
        for codigo in roles:
            if await uow.roles.get_by_id(codigo) is None:
                await uow.roles.create(Rol(codigo=codigo, descripcion=codigo))
        user = await uow.usuarios.create(
            Usuario(
                nombre="Seed",
                apellido="User",
                email=email,
                password_hash=password_hash_for(password),
            )
        )
        for codigo in roles:
            await uow.usuarios_roles.create(UsuarioRol(usuario_id=user.id, rol_codigo=codigo))
        return user.id


def register_payload(**overrides) -> dict:
    payload = {
        "nombre": "Ada",
        "apellido": "Lovelace",
        "email": "ada@example.com",
        "password": "Secret123",
    }
    payload.update(overrides)
    return payload
