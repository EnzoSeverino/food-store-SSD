from __future__ import annotations

from fastapi import APIRouter, Depends, status

from app.core.uow import UnitOfWork
from app.modules.pedidos.schemas import (
    CrearPedidoRequest,
    PedidoCreateResponse,
    ValidacionPedidoResponse,
    ValidarPedidoRequest,
)
from app.modules.pedidos.service import crear_pedido, validar_pedido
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
