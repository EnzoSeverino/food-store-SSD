from __future__ import annotations

from collections.abc import Callable

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import ExpiredSignatureError, InvalidTokenError
from sqlalchemy import select

from app.core.security import decode_token
from app.core.uow import UnitOfWork
from app.modules.usuarios.model import UsuarioRol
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

    async with UnitOfWork() as uow:
        user = await uow.usuarios.get_by_id(user_id)
        if user is None:
            raise UnauthorizedError("User not found")
        if not user.activo:
            raise UnauthorizedError("Cuenta desactivada")
        result = await uow.session.execute(
            select(UsuarioRol.rol_codigo).where(UsuarioRol.usuario_id == user_id)
        )
        roles = [row[0] for row in result.all()]

    return AuthenticatedUser(user=user, roles=roles)


async def get_optional_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> AuthenticatedUser | None:
    if credentials is None or not credentials.credentials:
        return None

    token = credentials.credentials
    try:
        payload = decode_token(token)
    except (ExpiredSignatureError, InvalidTokenError):
        return None

    sub = payload.get("sub")
    if not sub:
        return None
    try:
        user_id = int(sub)
    except (TypeError, ValueError):
        return None

    async with UnitOfWork() as uow:
        user = await uow.usuarios.get_by_id(user_id)
        if user is None or not user.activo:
            return None
        result = await uow.session.execute(
            select(UsuarioRol.rol_codigo).where(UsuarioRol.usuario_id == user_id)
        )
        roles = [row[0] for row in result.all()]

    return AuthenticatedUser(user=user, roles=roles)


def require_role(roles: list[str]) -> Callable:
    async def dependency(current_user: AuthenticatedUser = Depends(get_current_user)) -> AuthenticatedUser:
        user_roles = set(current_user.roles or [])
        if not user_roles.intersection(set(roles)):
            raise ForbiddenError("Insufficient role")
        return current_user

    return dependency
