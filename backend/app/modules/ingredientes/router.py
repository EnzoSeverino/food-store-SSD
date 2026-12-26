from __future__ import annotations

from fastapi import APIRouter, Depends, Path, Query, Response, status

from app.core.uow import UnitOfWork
from app.modules.ingredientes.schemas import (
    IngredientCreateRequest,
    IngredientListResponse,
    IngredientResponse,
    IngredientUpdateRequest,
)
from app.modules.ingredientes.service import (
    create_ingredient,
    delete_ingredient,
    list_ingredients,
    update_ingredient,
)
from app.shared.dependencies import require_role
from app.shared.schemas import INT64_MAX

router = APIRouter(prefix="/ingredientes", tags=["ingredientes"])

MANAGEMENT_ROLES = ["STOCK", "ADMIN"]


@router.get(
    "",
    response_model=IngredientListResponse,
    dependencies=[Depends(require_role(MANAGEMENT_ROLES))],
)
async def get_ingredients(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    es_alergeno: bool | None = Query(default=None),
) -> IngredientListResponse:
    async with UnitOfWork(readonly=True) as uow:
        return await list_ingredients(uow, skip=skip, limit=limit, es_alergeno=es_alergeno)


@router.post(
    "",
    response_model=IngredientResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_role(MANAGEMENT_ROLES))],
)
async def post_ingredient(body: IngredientCreateRequest) -> IngredientResponse:
    async with UnitOfWork() as uow:
        return await create_ingredient(uow, nombre=body.nombre, es_alergeno=body.es_alergeno)


@router.put(
    "/{ingrediente_id}",
    response_model=IngredientResponse,
    dependencies=[Depends(require_role(MANAGEMENT_ROLES))],
)
async def put_ingredient(
    body: IngredientUpdateRequest,
    ingrediente_id: int = Path(gt=0, le=INT64_MAX),
) -> IngredientResponse:
    async with UnitOfWork() as uow:
        return await update_ingredient(
            uow,
            ingrediente_id=ingrediente_id,
            nombre=body.nombre,
            es_alergeno=body.es_alergeno,
        )


@router.delete(
    "/{ingrediente_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_role(MANAGEMENT_ROLES))],
)
async def remove_ingredient(ingrediente_id: int = Path(gt=0, le=INT64_MAX)) -> Response:
    async with UnitOfWork() as uow:
        await delete_ingredient(uow, ingrediente_id=ingrediente_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
