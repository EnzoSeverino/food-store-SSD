from __future__ import annotations

from fastapi import APIRouter, Depends, Path, Query

from app.core.uow import UnitOfWork
from app.shared.schemas import INT64_MAX
from app.modules.admin.schemas import (
    ActualizarUsuarioAdminRequest,
    CambiarEstadoUsuarioRequest,
    RolCodigo,
    UsuarioAdminListResponse,
    UsuarioAdminRead,
)
from app.modules.admin.service import (
    actualizar_usuario,
    cambiar_estado,
    listar_usuarios,
)
from app.shared.auth import AuthenticatedUser
from app.shared.dependencies import require_role


router = APIRouter(prefix="/admin", tags=["admin"])

ADMIN_ROLES = ["ADMIN"]


@router.get(
    "/usuarios",
    response_model=UsuarioAdminListResponse,
    dependencies=[Depends(require_role(ADMIN_ROLES))],
)
async def get_usuarios(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    busqueda: str | None = Query(default=None, max_length=100),
    rol: RolCodigo | None = Query(default=None),
) -> UsuarioAdminListResponse:
    async with UnitOfWork() as uow:
        return await listar_usuarios(
            uow,
            skip=skip,
            limit=limit,
            busqueda=busqueda,
            rol=rol,
        )


@router.put("/usuarios/{usuario_id}", response_model=UsuarioAdminRead)
async def put_usuario(
    body: ActualizarUsuarioAdminRequest,
    usuario_id: int = Path(gt=0, le=INT64_MAX),
    actor: AuthenticatedUser = Depends(require_role(ADMIN_ROLES)),
) -> UsuarioAdminRead:
    async with UnitOfWork() as uow:
        return await actualizar_usuario(uow, usuario_id=usuario_id, actor=actor, data=body)


@router.patch("/usuarios/{usuario_id}/estado", response_model=UsuarioAdminRead)
async def patch_usuario_estado(
    body: CambiarEstadoUsuarioRequest,
    usuario_id: int = Path(gt=0, le=INT64_MAX),
    actor: AuthenticatedUser = Depends(require_role(ADMIN_ROLES)),
) -> UsuarioAdminRead:
    async with UnitOfWork() as uow:
        return await cambiar_estado(uow, usuario_id=usuario_id, actor=actor, activo=body.activo)
