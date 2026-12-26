from __future__ import annotations

from fastapi import APIRouter, Depends, Path, Response, status

from app.core.uow import UnitOfWork
from app.modules.categorias.schemas import (
    CategoryCreateRequest,
    CategoryResponse,
    CategoryTreeNode,
    CategoryUpdateRequest,
)
from app.modules.categorias.service import (
    create_category,
    delete_category,
    list_category_tree,
    update_category,
)
from app.shared.dependencies import require_role
from app.shared.schemas import INT64_MAX

router = APIRouter(prefix="/categorias", tags=["categorias"])

MANAGEMENT_ROLES = ["STOCK", "ADMIN"]


@router.get("", response_model=list[CategoryTreeNode])
async def get_category_tree() -> list[CategoryTreeNode]:
    async with UnitOfWork(readonly=True) as uow:
        return await list_category_tree(uow)


@router.post(
    "",
    response_model=CategoryResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_role(MANAGEMENT_ROLES))],
)
async def post_category(body: CategoryCreateRequest) -> CategoryResponse:
    async with UnitOfWork() as uow:
        return await create_category(uow, nombre=body.nombre, padre_id=body.padre_id)


@router.put(
    "/{categoria_id}",
    response_model=CategoryResponse,
    dependencies=[Depends(require_role(MANAGEMENT_ROLES))],
)
async def put_category(
    body: CategoryUpdateRequest,
    categoria_id: int = Path(gt=0, le=INT64_MAX),
) -> CategoryResponse:
    async with UnitOfWork() as uow:
        return await update_category(
            uow,
            categoria_id=categoria_id,
            nombre=body.nombre,
            padre_id=body.padre_id,
        )


@router.delete(
    "/{categoria_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_role(MANAGEMENT_ROLES))],
)
async def remove_category(categoria_id: int = Path(gt=0, le=INT64_MAX)) -> Response:
    async with UnitOfWork() as uow:
        await delete_category(uow, categoria_id=categoria_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
