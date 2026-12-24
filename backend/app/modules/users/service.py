from __future__ import annotations

from sqlalchemy.exc import IntegrityError

from app.core.security import hash_password, verify_password
from app.core.uow import UnitOfWork
from app.modules.auth.schemas import UserResponse
from app.modules.auth.service import build_user_response, find_user_by_email, get_user_roles
from app.modules.refreshtokens.service import revoke_all_active
from app.modules.users.schemas import ChangePasswordRequest, UpdateProfileRequest
from app.shared.auth import AuthenticatedUser
from app.shared.errors import ConflictError, InputValidationError, UnauthorizedError


EMAIL_ALREADY_REGISTERED = "Email already registered"
CURRENT_PASSWORD_FIELD = "body.current_password"
CURRENT_PASSWORD_MESSAGE = "Current password is incorrect"


async def get_profile(current_user: AuthenticatedUser) -> UserResponse:
    """Build the own-profile response from the authenticated identity."""
    return build_user_response(current_user.user, current_user.roles)


async def update_profile(
    uow: UnitOfWork,
    *,
    user_id: int,
    data: UpdateProfileRequest,
) -> UserResponse:
    user = await uow.usuarios.get_by_id(user_id)
    if user is None:
        raise UnauthorizedError("User not found")

    existing = await find_user_by_email(uow, data.email, incluir_eliminados=True)
    if existing is not None and existing.id != user.id:
        raise ConflictError(EMAIL_ALREADY_REGISTERED)

    email_changed = data.email != user.email

    try:
        updated = await uow.usuarios.update(user, data.model_dump())
    except IntegrityError as exc:
        raise ConflictError(EMAIL_ALREADY_REGISTERED) from exc

    if email_changed:
        await revoke_all_active(uow, usuario_id=updated.id)

    roles = await get_user_roles(uow, updated.id)
    return build_user_response(updated, roles)


async def change_password(
    uow: UnitOfWork,
    *,
    user_id: int,
    data: ChangePasswordRequest,
) -> None:
    user = await uow.usuarios.get_by_id(user_id)
    if user is None:
        raise UnauthorizedError("User not found")

    if not verify_password(data.current_password, user.password_hash):
        raise InputValidationError(
            CURRENT_PASSWORD_MESSAGE,
            errors=[{"field": CURRENT_PASSWORD_FIELD, "message": CURRENT_PASSWORD_MESSAGE}],
        )

    await uow.usuarios.update(user, {"password_hash": hash_password(data.new_password)})
    await revoke_all_active(uow, usuario_id=user.id)
