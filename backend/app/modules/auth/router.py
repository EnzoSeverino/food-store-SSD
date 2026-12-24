from __future__ import annotations

from fastapi import APIRouter, Depends, Request, Response, status

from app.core.rate_limit import limiter
from app.core.uow import UnitOfWork
from app.modules.auth.schemas import (
    LoginRequest,
    LogoutRequest,
    RefreshRequest,
    RegisterRequest,
    TokenResponse,
    UserResponse,
)
from app.modules.auth.service import (
    authenticate_user,
    build_token_response,
    build_user_response,
    get_user_roles,
    issue_session_tokens,
    register_user,
)
from app.modules.refreshtokens.service import revoke_refresh_token, rotate_refresh_token
from app.shared.auth import AuthenticatedUser
from app.shared.dependencies import get_current_user
from app.shared.errors import UnauthorizedError


router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
@limiter.limit("3/hour")
async def register(request: Request, body: RegisterRequest) -> TokenResponse:
    async with UnitOfWork() as uow:
        user, roles = await register_user(uow, body)
        return await issue_session_tokens(uow, user=user, roles=roles)


@router.post("/login", response_model=TokenResponse)
@limiter.limit("5/15minutes")
async def login(request: Request, body: LoginRequest) -> TokenResponse:
    async with UnitOfWork() as uow:
        authenticated = await authenticate_user(uow, email=body.email, password=body.password)
        return await issue_session_tokens(uow, user=authenticated.user, roles=authenticated.roles)


@router.post("/refresh", response_model=TokenResponse)
@limiter.limit("30/minute")
async def refresh(request: Request, body: RefreshRequest) -> TokenResponse:
    async with UnitOfWork() as uow:
        outcome = await rotate_refresh_token(uow, raw_token=body.refresh_token)
        if outcome.replay_detected or outcome.issued is None:
            tokens: TokenResponse | None = None
        else:
            user = await uow.usuarios.get_by_id(outcome.issued.entity.usuario_id)
            if user is None:
                raise UnauthorizedError("User not found")
            if not user.activo:
                raise UnauthorizedError("Cuenta desactivada")
            roles = await get_user_roles(uow, user.id)
            tokens = build_token_response(
                user=user,
                roles=roles,
                refresh_token=outcome.issued.token,
            )

    # Raising after the context commits keeps the replay revocation persisted.
    if tokens is None:
        raise UnauthorizedError("Refresh token reuse detected")
    return tokens


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    body: LogoutRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> Response:
    async with UnitOfWork() as uow:
        await revoke_refresh_token(uow, raw_token=body.refresh_token, usuario_id=current_user.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/me", response_model=UserResponse)
async def me(current_user: AuthenticatedUser = Depends(get_current_user)) -> UserResponse:
    return build_user_response(current_user.user, current_user.roles)
