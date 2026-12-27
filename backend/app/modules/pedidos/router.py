from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, Path, Query, status

from app.core.uow import UnitOfWork
from app.modules.pedidos.schemas import (
    AvanzarEstadoRequest,
    CrearPedidoRequest,
    EstadoPedidoCodigo,
    HistorialRead,
    PedidoCreateResponse,
    PedidoDetailResponse,
    PedidoEstadoResponse,
    PedidoListResponse,
    ValidacionPedidoResponse,
    ValidarPedidoRequest,
)
from app.modules.pedidos.service import (
    avanzar_estado,
    crear_pedido,
    listar_pedidos,
    obtener_historial,
    obtener_pedido,
    validar_pedido,
)
from app.shared.auth import AuthenticatedUser
from app.shared.dependencies import require_role
from app.shared.schemas import INT64_MAX

router = APIRouter(prefix="/pedidos", tags=["pedidos"])


@router.get("", response_model=PedidoListResponse)
async def get_pedidos(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    estado: EstadoPedidoCodigo | None = Query(default=None),
    desde: date | None = Query(default=None),
    hasta: date | None = Query(default=None),
    busqueda: str | None = Query(default=None, max_length=100),
    solo_propios: bool = Query(default=False),
    current_user: AuthenticatedUser = Depends(require_role(["CLIENT", "PEDIDOS", "ADMIN"])),
) -> PedidoListResponse:
    async with UnitOfWork(readonly=True) as uow:
        return await listar_pedidos(
            uow,
            actor=current_user,
            skip=skip,
            limit=limit,
            estado=estado,
            desde=desde,
            hasta=hasta,
            busqueda=busqueda,
            solo_propios=solo_propios,
        )


@router.post("", response_model=PedidoCreateResponse, status_code=status.HTTP_201_CREATED)
async def post_pedido(
    body: CrearPedidoRequest,
    current_user: AuthenticatedUser = Depends(require_role(["CLIENT", "ADMIN"])),
) -> PedidoCreateResponse:
    async with UnitOfWork() as uow:
        return await crear_pedido(uow, usuario_id=current_user.id, data=body)


@router.post("/validar", response_model=ValidacionPedidoResponse)
async def post_validar_pedido(
    body: ValidarPedidoRequest,
    current_user: AuthenticatedUser = Depends(require_role(["CLIENT", "ADMIN"])),
) -> ValidacionPedidoResponse:
    async with UnitOfWork(readonly=True) as uow:
        return await validar_pedido(uow, body.items)


@router.get("/{pedido_id}", response_model=PedidoDetailResponse)
async def get_pedido(
    pedido_id: int = Path(gt=0, le=INT64_MAX),
    current_user: AuthenticatedUser = Depends(require_role(["CLIENT", "PEDIDOS", "ADMIN"])),
) -> PedidoDetailResponse:
    async with UnitOfWork(readonly=True) as uow:
        return await obtener_pedido(uow, pedido_id, current_user)


@router.get("/{pedido_id}/historial", response_model=list[HistorialRead])
async def get_pedido_historial(
    pedido_id: int = Path(gt=0, le=INT64_MAX),
    current_user: AuthenticatedUser = Depends(require_role(["CLIENT", "PEDIDOS", "ADMIN"])),
) -> list[HistorialRead]:
    async with UnitOfWork(readonly=True) as uow:
        return await obtener_historial(uow, pedido_id, current_user)


@router.patch("/{pedido_id}/estado", response_model=PedidoEstadoResponse)
async def patch_pedido_estado(
    body: AvanzarEstadoRequest,
    pedido_id: int = Path(gt=0, le=INT64_MAX),
    current_user: AuthenticatedUser = Depends(require_role(["CLIENT", "PEDIDOS", "ADMIN"])),
) -> PedidoEstadoResponse:
    async with UnitOfWork() as uow:
        return await avanzar_estado(
            uow,
            pedido_id=pedido_id,
            nuevo_estado=body.nuevo_estado,
            actor=current_user,
            motivo=body.motivo,
        )
