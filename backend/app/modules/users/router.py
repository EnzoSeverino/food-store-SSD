from __future__ import annotations

from fastapi import APIRouter, Depends, Request, Response, status

from app.core.rate_limit import limiter
from app.core.uow import UnitOfWork
from app.modules.auth.schemas import UserResponse
from app.modules.users.schemas import ChangePasswordRequest, UpdateProfileRequest
from app.modules.users.service import change_password, get_profile, update_profile
from app.shared.auth import AuthenticatedUser
from app.shared.dependencies import get_current_user


router = APIRouter(prefix="/users", tags=["users"])


@router.get("/me", response_model=UserResponse)
async def get_me(current_user: AuthenticatedUser = Depends(get_current_user)) -> UserResponse:
    return await get_profile(current_user)


@router.patch("/me", response_model=UserResponse)
async def patch_me(
    body: UpdateProfileRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> UserResponse:
    async with UnitOfWork() as uow:
        return await update_profile(uow, user_id=current_user.id, data=body)


@router.post("/me/password", status_code=status.HTTP_204_NO_CONTENT)
@limiter.limit("5/15minutes")
async def post_password(
    request: Request,
    body: ChangePasswordRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> Response:
    async with UnitOfWork() as uow:
        await change_password(uow, user_id=current_user.id, data=body)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
