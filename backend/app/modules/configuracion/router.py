from __future__ import annotations

from fastapi import APIRouter, Depends

from app.core.uow import UnitOfWork
from app.modules.configuracion.schemas import (
    ActualizarConfiguracionRequest,
    ConfiguracionListResponse,
)
from app.modules.configuracion.service import (
    actualizar_configuracion,
    listar_configuracion,
)
from app.shared.auth import AuthenticatedUser
from app.shared.dependencies import require_role


router = APIRouter(prefix="/admin/configuracion", tags=["configuracion"])

ADMIN_ROLES = ["ADMIN"]


@router.get(
    "",
    response_model=ConfiguracionListResponse,
    dependencies=[Depends(require_role(ADMIN_ROLES))],
)
async def get_configuracion() -> ConfiguracionListResponse:
    async with UnitOfWork() as uow:
        return await listar_configuracion(uow)


@router.put("", response_model=ConfiguracionListResponse)
async def put_configuracion(
    body: ActualizarConfiguracionRequest,
    actor: AuthenticatedUser = Depends(require_role(ADMIN_ROLES)),
) -> ConfiguracionListResponse:
    async with UnitOfWork() as uow:
        return await actualizar_configuracion(uow, actor=actor, data=body)
