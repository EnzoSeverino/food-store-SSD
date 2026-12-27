from __future__ import annotations

from sqlalchemy.exc import IntegrityError

from app.core.security import hash_password_async, verify_password_async
from app.core.uow import UnitOfWork
from app.modules.auth.schemas import UserResponse
from app.modules.auth.service import build_user_response, find_user_by_email, get_user_roles
from app.modules.refreshtokens.service import issue_refresh_token, revoke_all_active
from app.modules.users.schemas import ChangePasswordRequest, UpdateProfileRequest
from app.shared.auth import AuthenticatedUser
from app.shared.errors import ConflictError, InputValidationError, UnauthorizedError

EMAIL_ALREADY_REGISTERED = "Email already registered"
CURRENT_PASSWORD_FIELD = "body.current_password"
CURRENT_PASSWORD_MESSAGE = "Current password is incorrect"
CURRENT_PASSWORD_REQUIRED_MESSAGE = "Current password is required to change email"
OAUTH_NO_PASSWORD_DETAIL = "Accounts signed in with Google do not have a local password."
OAUTH_NO_PASSWORD_MESSAGE = "Esta cuenta inicia sesión con Google y no tiene contraseña local."


async def get_profile(current_user: AuthenticatedUser) -> UserResponse:
    """Build the own-profile response from the authenticated identity."""
    return build_user_response(current_user.user, current_user.roles)


async def update_profile(
    uow: UnitOfWork,
    *,
    user_id: int,
    data: UpdateProfileRequest,
) -> tuple[UserResponse, str | None]:
    user = await uow.usuarios.get_by_id(user_id)
    if user is None:
        raise UnauthorizedError("User not found")

    email_changed = data.email != user.email
    if email_changed:
        if user.password_hash is None:
            raise InputValidationError(
                OAUTH_NO_PASSWORD_DETAIL,
                type_slug="oauth-no-password",
                errors=[{"field": CURRENT_PASSWORD_FIELD, "message": OAUTH_NO_PASSWORD_MESSAGE}],
            )
        if not data.current_password:
            raise InputValidationError(
                CURRENT_PASSWORD_REQUIRED_MESSAGE,
                errors=[{"field": CURRENT_PASSWORD_FIELD, "message": CURRENT_PASSWORD_REQUIRED_MESSAGE}],
            )
        if not await verify_password_async(data.current_password, user.password_hash):
            raise InputValidationError(
                CURRENT_PASSWORD_MESSAGE,
                errors=[{"field": CURRENT_PASSWORD_FIELD, "message": CURRENT_PASSWORD_MESSAGE}],
            )

    existing = await find_user_by_email(uow, data.email, incluir_eliminados=True)
    if existing is not None and existing.id != user.id:
        raise ConflictError(EMAIL_ALREADY_REGISTERED)

    try:
        updated = await uow.usuarios.update(
            user,
            {
                "nombre": data.nombre,
                "apellido": data.apellido,
                "email": data.email,
            },
        )
    except IntegrityError as exc:
        raise ConflictError(EMAIL_ALREADY_REGISTERED) from exc

    new_refresh_token: str | None = None
    if email_changed:
        await revoke_all_active(uow, usuario_id=updated.id)
        issued = await issue_refresh_token(uow, usuario_id=updated.id)
        new_refresh_token = issued.token

    roles = await get_user_roles(uow, updated.id)
    return build_user_response(updated, roles), new_refresh_token


async def change_password(
    uow: UnitOfWork,
    *,
    user_id: int,
    data: ChangePasswordRequest,
) -> str:
    user = await uow.usuarios.get_by_id(user_id)
    if user is None:
        raise UnauthorizedError("User not found")

    if user.password_hash is None:
        raise InputValidationError(
            OAUTH_NO_PASSWORD_DETAIL,
            type_slug="oauth-no-password",
            errors=[{"field": CURRENT_PASSWORD_FIELD, "message": OAUTH_NO_PASSWORD_MESSAGE}],
        )

    if not await verify_password_async(data.current_password, user.password_hash):
        raise InputValidationError(
            CURRENT_PASSWORD_MESSAGE,
            errors=[{"field": CURRENT_PASSWORD_FIELD, "message": CURRENT_PASSWORD_MESSAGE}],
        )

    await uow.usuarios.update(user, {"password_hash": await hash_password_async(data.new_password)})
    await revoke_all_active(uow, usuario_id=user.id)
    issued = await issue_refresh_token(uow, usuario_id=user.id)
    return issued.token
