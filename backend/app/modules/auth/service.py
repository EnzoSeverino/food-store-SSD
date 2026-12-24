from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.core.security import (
    access_token_expires_in,
    create_access_token,
    hash_password,
    verify_password,
)
from app.core.uow import UnitOfWork
from app.modules.auth.schemas import RegisterRequest, TokenResponse, UserResponse
from app.modules.refreshtokens.service import issue_refresh_token
from app.modules.usuarios.model import Usuario, UsuarioRol
from app.shared.auth import AuthenticatedUser
from app.shared.errors import ConflictError, ForbiddenError, UnauthorizedError


CLIENT_ROLE = "CLIENT"

# Precomputed bcrypt hash used to keep the timing of an unknown email close to
# the timing of a wrong password. The plaintext is never accepted.
DUMMY_PASSWORD_HASH = "$2b$12$YCEvLsRJeyhEhaEhVVFOh.hYv/RlQk8ljrEQGaJNmZimjBTAYVsQC"

INVALID_CREDENTIALS_DETAIL = "Invalid email or password"


async def find_user_by_email(
    uow: UnitOfWork,
    email: str,
    *,
    incluir_eliminados: bool = False,
) -> Usuario | None:
    stmt = select(Usuario).where(Usuario.email == email)
    if not incluir_eliminados:
        stmt = stmt.where(Usuario.deleted_at.is_(None))
    result = await uow.session.execute(stmt)
    return result.scalars().first()


async def get_user_roles(uow: UnitOfWork, usuario_id: int) -> list[str]:
    result = await uow.session.execute(
        select(UsuarioRol.rol_codigo).where(UsuarioRol.usuario_id == usuario_id)
    )
    return [row[0] for row in result.all()]


async def register_user(uow: UnitOfWork, data: RegisterRequest) -> tuple[Usuario, list[str]]:
    existing = await find_user_by_email(uow, data.email, incluir_eliminados=True)
    if existing is not None:
        raise ConflictError("Email already registered")

    try:
        user = await uow.usuarios.create(
            Usuario(
                nombre=data.nombre,
                apellido=data.apellido,
                email=data.email,
                password_hash=hash_password(data.password),
            )
        )
    except IntegrityError as exc:
        raise ConflictError("Email already registered") from exc
    await uow.usuarios_roles.create(UsuarioRol(usuario_id=user.id, rol_codigo=CLIENT_ROLE))
    return user, [CLIENT_ROLE]


async def authenticate_user(uow: UnitOfWork, *, email: str, password: str) -> AuthenticatedUser:
    user = await find_user_by_email(uow, email, incluir_eliminados=False)

    if user is None:
        # Perform a real bcrypt check so the response time does not reveal
        # whether the email exists, then fail with the shared detail.
        verify_password(password, DUMMY_PASSWORD_HASH)
        raise UnauthorizedError(INVALID_CREDENTIALS_DETAIL)

    if not verify_password(password, user.password_hash):
        raise UnauthorizedError(INVALID_CREDENTIALS_DETAIL)

    if not user.activo:
        raise ForbiddenError("Cuenta desactivada")

    roles = await get_user_roles(uow, user.id)
    return AuthenticatedUser(user=user, roles=roles)


def build_token_response(
    *,
    user: Usuario,
    roles: list[str],
    refresh_token: str,
) -> TokenResponse:
    access_token = create_access_token(
        subject=str(user.id),
        email=user.email,
        roles=roles,
    )
    return TokenResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        token_type="bearer",
        expires_in=access_token_expires_in(),
    )


async def issue_session_tokens(
    uow: UnitOfWork,
    *,
    user: Usuario,
    roles: list[str],
) -> TokenResponse:
    issued = await issue_refresh_token(uow, usuario_id=user.id)
    return build_token_response(user=user, roles=roles, refresh_token=issued.token)


def build_user_response(user: Usuario, roles: list[str]) -> UserResponse:
    return UserResponse(
        id=user.id,
        nombre=user.nombre,
        apellido=user.apellido,
        email=user.email,
        roles=roles,
        created_at=user.created_at,
    )
