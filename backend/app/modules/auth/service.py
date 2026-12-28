from __future__ import annotations

import asyncio

from google.auth.exceptions import GoogleAuthError
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.core.config import get_settings
from app.core.security import (
    access_token_expires_in,
    create_access_token,
    hash_password_async,
    verify_password_async,
)
from app.core.uow import UnitOfWork
from app.modules.auth.schemas import RegisterRequest, TokenResponse, UserResponse
from app.modules.refreshtokens.service import issue_refresh_token
from app.modules.usuarios.model import Usuario, UsuarioRol
from app.shared.auth import AuthenticatedUser
from app.shared.errors import (
    ConflictError,
    ForbiddenError,
    ServiceUnavailableError,
    UnauthorizedError,
)
from app.shared.sanitize import sanitize_text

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
                password_hash=await hash_password_async(data.password),
            )
        )
    except IntegrityError as exc:
        raise ConflictError("Email already registered") from exc
    await uow.usuarios_roles.create(UsuarioRol(usuario_id=user.id, rol_codigo=CLIENT_ROLE))
    return user, [CLIENT_ROLE]


async def find_user_by_google_sub(
    uow: UnitOfWork,
    google_sub: str,
    *,
    incluir_eliminados: bool = False,
) -> Usuario | None:
    stmt = select(Usuario).where(Usuario.google_sub == google_sub)
    if not incluir_eliminados:
        stmt = stmt.where(Usuario.deleted_at.is_(None))
    result = await uow.session.execute(stmt)
    return result.scalars().first()


async def _verify_google_id_token(credential: str, client_id: str) -> dict:
    """Verify a Google Identity Services ID token in a worker thread."""
    return await asyncio.to_thread(
        google_id_token.verify_oauth2_token,
        credential,
        google_requests.Request(),
        client_id,
    )


async def authenticate_user(uow: UnitOfWork, *, email: str, password: str) -> AuthenticatedUser:
    user = await find_user_by_email(uow, email, incluir_eliminados=False)

    if user is None or user.password_hash is None:
        # Perform a real bcrypt check so the response time does not reveal
        # whether the email exists or is OAuth-only, then fail with the shared detail.
        await verify_password_async(password, DUMMY_PASSWORD_HASH)
        raise UnauthorizedError(INVALID_CREDENTIALS_DETAIL)

    if not await verify_password_async(password, user.password_hash):
        raise UnauthorizedError(INVALID_CREDENTIALS_DETAIL)

    if not user.activo:
        raise ForbiddenError("Cuenta desactivada")

    roles = await get_user_roles(uow, user.id)
    return AuthenticatedUser(user=user, roles=roles)


async def authenticate_with_google(uow: UnitOfWork, *, credential: str) -> AuthenticatedUser:
    client_id = get_settings().GOOGLE_CLIENT_ID.strip()
    if not client_id:
        raise ServiceUnavailableError(
            "Google login is not configured.",
            type_slug="google-auth-not-configured",
        )

    try:
        claims = await _verify_google_id_token(credential, client_id)
    except (ValueError, GoogleAuthError) as exc:
        raise UnauthorizedError(
            "Invalid Google token",
            type_slug="invalid-google-token",
        ) from exc

    sub = str(claims.get("sub") or "").strip()
    email = str(claims.get("email") or "").strip().lower()
    email_verified = claims.get("email_verified") is True
    if not sub or not email or not email_verified:
        raise UnauthorizedError(
            "Invalid Google token",
            type_slug="invalid-google-token",
        )

    user = await find_user_by_google_sub(uow, sub, incluir_eliminados=True)
    if user is not None:
        if user.deleted_at is not None:
            raise UnauthorizedError("Invalid Google token", type_slug="invalid-google-token")
        if not user.activo:
            raise ForbiddenError("Cuenta desactivada")
    else:
        user = await find_user_by_email(uow, email, incluir_eliminados=True)
        if user is not None:
            if user.deleted_at is not None:
                raise UnauthorizedError("Invalid Google token", type_slug="invalid-google-token")
            if not user.activo:
                raise ForbiddenError("Cuenta desactivada")
            if user.google_sub is not None and user.google_sub != sub:
                raise ConflictError(
                    "Account is already linked to another Google account",
                    type_slug="google-account-conflict",
                )
            if user.google_sub is None:
                user = await uow.usuarios.update(user, {"google_sub": sub})
        else:
            fallback_name = email.split("@", 1)[0] or "Usuario"
            nombre = (sanitize_text(str(claims.get("given_name") or "")).strip() or fallback_name)[:100]
            apellido = sanitize_text(str(claims.get("family_name") or "")).strip()[:100]
            try:
                user = await uow.usuarios.create(
                    Usuario(
                        nombre=nombre,
                        apellido=apellido,
                        email=email,
                        password_hash=None,
                        google_sub=sub,
                    )
                )
            except IntegrityError as exc:
                raise ConflictError("Email already registered") from exc
            await uow.usuarios_roles.create(UsuarioRol(usuario_id=user.id, rol_codigo=CLIENT_ROLE))

    roles = await get_user_roles(uow, user.id)
    return AuthenticatedUser(user=user, roles=roles)


def build_token_response(
    *,
    user: Usuario,
    roles: list[str],
) -> TokenResponse:
    access_token = create_access_token(
        subject=str(user.id),
        email=user.email,
        roles=roles,
    )
    return TokenResponse(
        access_token=access_token,
        token_type="bearer",
        expires_in=access_token_expires_in(),
    )


async def issue_session_tokens(
    uow: UnitOfWork,
    *,
    user: Usuario,
    roles: list[str],
) -> tuple[TokenResponse, str]:
    issued = await issue_refresh_token(uow, usuario_id=user.id)
    return build_token_response(user=user, roles=roles), issued.token


def build_user_response(user: Usuario, roles: list[str]) -> UserResponse:
    return UserResponse(
        id=user.id,
        nombre=user.nombre,
        apellido=user.apellido,
        email=user.email,
        roles=roles,
        created_at=user.created_at,
    )
