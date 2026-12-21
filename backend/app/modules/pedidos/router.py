from __future__ import annotations

from fastapi import APIRouter, Depends, status

from app.core.uow import UnitOfWork
from app.modules.pedidos.schemas import (
    AvanzarEstadoRequest,
    CrearPedidoRequest,
    HistorialRead,
    PedidoCreateResponse,
    PedidoEstadoResponse,
    ValidacionPedidoResponse,
    ValidarPedidoRequest,
)
from app.modules.pedidos.service import avanzar_estado, crear_pedido, obtener_historial, validar_pedido
from app.shared.auth import AuthenticatedUser
from app.shared.dependencies import require_role

router = APIRouter(prefix="/pedidos", tags=["pedidos"])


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
    async with UnitOfWork() as uow:
        return await validar_pedido(uow, body.items)


@router.get("/{pedido_id}/historial", response_model=list[HistorialRead])
async def get_pedido_historial(
    pedido_id: int,
    current_user: AuthenticatedUser = Depends(require_role(["CLIENT", "PEDIDOS", "ADMIN"])),
) -> list[HistorialRead]:
    async with UnitOfWork() as uow:
        return await obtener_historial(uow, pedido_id, current_user)


@router.patch("/{pedido_id}/estado", response_model=PedidoEstadoResponse)
async def patch_pedido_estado(
    pedido_id: int,
    body: AvanzarEstadoRequest,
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
