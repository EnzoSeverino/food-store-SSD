from __future__ import annotations

from fastapi import APIRouter, Depends, Path, Response, status

from app.core.uow import UnitOfWork
from app.modules.direcciones.schemas import AddressCreateRequest, AddressResponse, AddressUpdateRequest
from app.modules.direcciones.service import (
    create_address,
    delete_address,
    list_addresses,
    set_principal_address,
    update_address,
)
from app.shared.auth import AuthenticatedUser
from app.shared.dependencies import get_current_user
from app.shared.schemas import INT64_MAX

router = APIRouter(prefix="/direcciones", tags=["direcciones"])


@router.get("", response_model=list[AddressResponse])
async def get_my_addresses(
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> list[AddressResponse]:
    async with UnitOfWork(readonly=True) as uow:
        return await list_addresses(uow, usuario_id=current_user.id)


@router.post("", response_model=AddressResponse, status_code=status.HTTP_201_CREATED)
async def post_address(
    body: AddressCreateRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> AddressResponse:
    async with UnitOfWork() as uow:
        return await create_address(uow, usuario_id=current_user.id, data=body)


@router.put("/{direccion_id}", response_model=AddressResponse)
async def put_address(
    body: AddressUpdateRequest,
    direccion_id: int = Path(gt=0, le=INT64_MAX),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> AddressResponse:
    async with UnitOfWork() as uow:
        return await update_address(uow, usuario_id=current_user.id, direccion_id=direccion_id, data=body)


@router.delete("/{direccion_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_address(
    direccion_id: int = Path(gt=0, le=INT64_MAX),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> Response:
    async with UnitOfWork() as uow:
        await delete_address(uow, usuario_id=current_user.id, direccion_id=direccion_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.patch("/{direccion_id}/principal", response_model=AddressResponse)
async def patch_address_principal(
    direccion_id: int = Path(gt=0, le=INT64_MAX),
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> AddressResponse:
    async with UnitOfWork() as uow:
        return await set_principal_address(uow, usuario_id=current_user.id, direccion_id=direccion_id)
