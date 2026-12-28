from __future__ import annotations

from fastapi import APIRouter, Depends, Request, Response, status

from app.core.config import get_settings
from app.core.rate_limit import limiter
from app.core.uow import UnitOfWork
from app.modules.auth.cookies import (
    clear_refresh_cookie,
    set_refresh_cookie,
    validate_cookie_origin,
)
from app.modules.auth.schemas import (
    GoogleAuthRequest,
    LoginRequest,
    RegisterRequest,
    TokenResponse,
    UserResponse,
)
from app.modules.auth.service import (
    authenticate_user,
    authenticate_with_google,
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
async def register(request: Request, response: Response, body: RegisterRequest) -> TokenResponse:
    async with UnitOfWork() as uow:
        user, roles = await register_user(uow, body)
        tokens, raw_refresh = await issue_session_tokens(uow, user=user, roles=roles)
    set_refresh_cookie(response, raw_refresh)
    return tokens


@router.post("/login", response_model=TokenResponse)
@limiter.limit("5/15minutes")
async def login(request: Request, response: Response, body: LoginRequest) -> TokenResponse:
    async with UnitOfWork() as uow:
        authenticated = await authenticate_user(uow, email=body.email, password=body.password)
        tokens, raw_refresh = await issue_session_tokens(
            uow,
            user=authenticated.user,
            roles=authenticated.roles,
        )
    set_refresh_cookie(response, raw_refresh)
    return tokens


@router.post("/google", response_model=TokenResponse)
@limiter.limit("10/15minutes")
async def google_login(
    request: Request,
    response: Response,
    body: GoogleAuthRequest,
) -> TokenResponse:
    async with UnitOfWork() as uow:
        authenticated = await authenticate_with_google(uow, credential=body.credential)
        tokens, raw_refresh = await issue_session_tokens(
            uow,
            user=authenticated.user,
            roles=authenticated.roles,
        )
    set_refresh_cookie(response, raw_refresh)
    return tokens


@router.post("/refresh", response_model=TokenResponse)
@limiter.limit("30/minute")
async def refresh(request: Request, response: Response) -> TokenResponse:
    validate_cookie_origin(request)
    raw_token = request.cookies.get(get_settings().REFRESH_COOKIE_NAME)
    if not raw_token:
        raise UnauthorizedError("Missing refresh token")

    tokens: TokenResponse | None = None
    new_refresh: str | None = None
    async with UnitOfWork() as uow:
        outcome = await rotate_refresh_token(uow, raw_token=raw_token)
        if not outcome.replay_detected and outcome.issued is not None:
            user = await uow.usuarios.get_by_id(outcome.issued.entity.usuario_id)
            if user is None:
                raise UnauthorizedError("User not found")
            if not user.activo:
                raise UnauthorizedError("Cuenta desactivada")
            roles = await get_user_roles(uow, user.id)
            tokens = build_token_response(user=user, roles=roles)
            new_refresh = outcome.issued.token

    # Raising after the context commits keeps the replay revocation persisted.
    if tokens is None or new_refresh is None:
        raise UnauthorizedError("Refresh token reuse detected")
    set_refresh_cookie(response, new_refresh)
    return tokens


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> Response:
    validate_cookie_origin(request)
    raw_token = request.cookies.get(get_settings().REFRESH_COOKIE_NAME)
    if raw_token:
        async with UnitOfWork() as uow:
            await revoke_refresh_token(uow, raw_token=raw_token, usuario_id=current_user.id)
    res = Response(status_code=status.HTTP_204_NO_CONTENT)
    clear_refresh_cookie(res)
    return res


@router.get("/me", response_model=UserResponse)
async def me(current_user: AuthenticatedUser = Depends(get_current_user)) -> UserResponse:
    return build_user_response(current_user.user, current_user.roles)
