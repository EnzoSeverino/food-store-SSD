from __future__ import annotations

from sqlalchemy.exc import IntegrityError

from app.core.uow import UnitOfWork
from app.modules.admin.schemas import (
    ActualizarUsuarioAdminRequest,
    RolCodigo,
    UsuarioAdminListResponse,
    UsuarioAdminRead,
)
from app.modules.auth.service import find_user_by_email
from app.modules.refreshtokens.service import revoke_all_active
from app.modules.usuarios.model import Usuario
from app.shared.auth import AuthenticatedUser
from app.shared.errors import ConflictError, NotFoundError

EMAIL_ALREADY_REGISTERED = "Email already registered"
LAST_ADMIN_CONFLICT = "At least one active ADMIN must remain."


def _build_read(usuario: Usuario, roles: list[str]) -> UsuarioAdminRead:
    return UsuarioAdminRead(
        id=usuario.id,
        nombre=usuario.nombre,
        apellido=usuario.apellido,
        email=usuario.email,
        roles=sorted(roles),
        activo=usuario.activo,
        created_at=usuario.created_at,
    )


async def listar_usuarios(
    uow: UnitOfWork,
    *,
    skip: int = 0,
    limit: int = 20,
    busqueda: str | None = None,
    rol: RolCodigo | None = None,
) -> UsuarioAdminListResponse:
    usuarios, roles_por_usuario, total = await uow.admin_usuarios.listar(
        skip=skip,
        limit=limit,
        busqueda=busqueda,
        rol=rol,
    )
    items = [_build_read(usuario, roles_por_usuario.get(usuario.id, [])) for usuario in usuarios]
    return UsuarioAdminListResponse(items=items, total=total, skip=skip, limit=limit)


async def _assert_admin_remains(uow: UnitOfWork, *, target_id: int) -> None:
    active_admin_ids = await uow.admin_usuarios.get_active_admin_ids_for_update()
    if any(admin_id != target_id for admin_id in active_admin_ids):
        return
    raise ConflictError(LAST_ADMIN_CONFLICT)


async def actualizar_usuario(
    uow: UnitOfWork,
    *,
    usuario_id: int,
    actor: AuthenticatedUser,
    data: ActualizarUsuarioAdminRequest,
) -> UsuarioAdminRead:
    usuario = await uow.usuarios.get_by_id(usuario_id)
    if usuario is None:
        raise NotFoundError("User not found.")

    existing = await find_user_by_email(uow, data.email, incluir_eliminados=True)
    if existing is not None and existing.id != usuario.id:
        raise ConflictError(EMAIL_ALREADY_REGISTERED)

    current_roles = await uow.admin_usuarios.roles_de_usuario(usuario.id)
    desired_roles = list(dict.fromkeys(data.roles))

    if usuario.activo and "ADMIN" in current_roles and "ADMIN" not in desired_roles:
        await _assert_admin_remains(uow, target_id=usuario.id)

    try:
        updated = await uow.usuarios.update(
            usuario,
            {
                "nombre": data.nombre,
                "apellido": data.apellido,
                "email": data.email,
            },
        )
    except IntegrityError as exc:
        raise ConflictError(EMAIL_ALREADY_REGISTERED) from exc

    try:
        await uow.admin_usuarios.reemplazar_roles(usuario.id, desired_roles, actor_id=actor.id)
    except IntegrityError as exc:
        raise ConflictError("User roles could not be updated due to a constraint conflict.") from exc
    await revoke_all_active(uow, usuario_id=usuario.id)
    roles = await uow.admin_usuarios.roles_de_usuario(usuario.id)
    return _build_read(updated, roles)


async def cambiar_estado(
    uow: UnitOfWork,
    *,
    usuario_id: int,
    actor: AuthenticatedUser,
    activo: bool,
) -> UsuarioAdminRead:
    usuario = await uow.usuarios.get_by_id(usuario_id)
    if usuario is None:
        raise NotFoundError("User not found.")

    current_roles = await uow.admin_usuarios.roles_de_usuario(usuario.id)
    if usuario.activo and not activo and "ADMIN" in current_roles:
        await _assert_admin_remains(uow, target_id=usuario.id)

    updated = await uow.usuarios.update(usuario, {"activo": activo})
    if not activo:
        await revoke_all_active(uow, usuario_id=usuario.id)

    roles = await uow.admin_usuarios.roles_de_usuario(usuario.id)
    return _build_read(updated, roles)
