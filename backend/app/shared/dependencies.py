from __future__ import annotations

from collections.abc import Callable

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import ExpiredSignatureError, InvalidTokenError
from sqlalchemy import select

from app.core.security import decode_token
from app.core.uow import UnitOfWork
from app.modules.usuarios.model import Usuario, UsuarioRol
from app.shared.auth import AuthenticatedUser
from app.shared.errors import ForbiddenError, UnauthorizedError

bearer_scheme = HTTPBearer(auto_error=False)


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> AuthenticatedUser:
    if credentials is None or not credentials.credentials:
        raise UnauthorizedError("Authentication required")

    token = credentials.credentials
    try:
        payload = decode_token(token)
    except ExpiredSignatureError:
        raise UnauthorizedError("Token expired") from None
    except InvalidTokenError:
        raise UnauthorizedError("Invalid token") from None

    sub = payload.get("sub")
    if not sub:
        raise UnauthorizedError("Invalid token payload")
    try:
        user_id = int(sub)
    except (TypeError, ValueError):
        raise UnauthorizedError("Invalid token payload") from None

    async with UnitOfWork(readonly=True) as uow:
        stmt = (
            select(Usuario, UsuarioRol.rol_codigo)
            .outerjoin(UsuarioRol, UsuarioRol.usuario_id == Usuario.id)
            .where(Usuario.id == user_id, Usuario.deleted_at.is_(None))
        )
        rows = (await uow.session.execute(stmt)).all()
        if not rows:
            raise UnauthorizedError("User not found")
        user = rows[0][0]
        if not user.activo:
            raise UnauthorizedError("Cuenta desactivada")
        roles = [row[1] for row in rows if row[1] is not None]

    return AuthenticatedUser(user=user, roles=roles)


async def get_optional_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> AuthenticatedUser | None:
    if request.headers.get("authorization") is None:
        return None
    return await get_current_user(credentials)


def require_role(roles: list[str]) -> Callable:
    async def dependency(current_user: AuthenticatedUser = Depends(get_current_user)) -> AuthenticatedUser:
        user_roles = set(current_user.roles or [])
        if not user_roles.intersection(set(roles)):
            raise ForbiddenError("Insufficient role")
        return current_user

    return dependency
