from __future__ import annotations

from decimal import Decimal

from fastapi import APIRouter, Depends, Path, Query, Response, status

from app.core.uow import UnitOfWork
from app.modules.productos.schemas import (
    ManagementProductDetail,
    ManagementProductListResponse,
    ProductAvailabilityRequest,
    ProductCategoriesReplaceRequest,
    ProductCreateRequest,
    ProductIngredientsReplaceRequest,
    ProductStockRequest,
    ProductUpdateRequest,
    PublicAllergenResponse,
    PublicProductDetail,
    PublicProductListResponse,
)
from app.modules.productos.service import (
    adjust_product_stock,
    create_product,
    delete_product,
    get_product,
    list_products,
    list_public_allergens,
    replace_product_categories,
    replace_product_ingredients,
    set_product_availability,
    update_product,
)
from app.shared.auth import AuthenticatedUser
from app.shared.dependencies import get_optional_current_user, require_role
from app.shared.schemas import INT64_MAX

router = APIRouter(prefix="/productos", tags=["productos"])
gestion_router = APIRouter(prefix="/gestion/productos", tags=["productos"])

MANAGEMENT_ROLES = ["STOCK", "ADMIN"]


def _is_management(current_user: AuthenticatedUser | None) -> bool:
    if current_user is None:
        return False
    return bool(set(current_user.roles or []) & set(MANAGEMENT_ROLES))


@router.get("", response_model=PublicProductListResponse | ManagementProductListResponse)
async def get_productos(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    categoria: int | None = Query(default=None, gt=0, le=INT64_MAX),
    busqueda: str | None = Query(default=None, max_length=100),
    precio_min: Decimal | None = Query(default=None, ge=0, max_digits=10, decimal_places=2),
    precio_max: Decimal | None = Query(default=None, ge=0, max_digits=10, decimal_places=2),
    disponible: bool | None = Query(default=None),
    incluir_eliminados: bool = Query(default=False),
    excluir_alergenos: str | None = Query(default=None),
    current_user: AuthenticatedUser | None = Depends(get_optional_current_user),
) -> PublicProductListResponse | ManagementProductListResponse:
    management = _is_management(current_user)
    async with UnitOfWork(readonly=True) as uow:
        return await list_products(
            uow,
            skip=skip,
            limit=limit,
            publico=not management,
            categoria_id=categoria,
            busqueda=busqueda,
            precio_min=precio_min,
            precio_max=precio_max,
            disponible=disponible if management else None,
            incluir_eliminados=incluir_eliminados if management else False,
            excluir_alergenos=excluir_alergenos,
        )


@router.get("/alergenos", response_model=list[PublicAllergenResponse])
async def get_productos_alergenos() -> list[PublicAllergenResponse]:
    async with UnitOfWork(readonly=True) as uow:
        return await list_public_allergens(uow)


@router.get("/{producto_id}", response_model=PublicProductDetail | ManagementProductDetail)
async def get_producto(
    producto_id: int = Path(gt=0, le=INT64_MAX),
    incluir_eliminados: bool = Query(default=False),
    current_user: AuthenticatedUser | None = Depends(get_optional_current_user),
) -> PublicProductDetail | ManagementProductDetail:
    management = _is_management(current_user)
    async with UnitOfWork(readonly=True) as uow:
        return await get_product(
            uow,
            producto_id=producto_id,
            publico=not management,
            incluir_eliminados=incluir_eliminados if management else False,
        )


@router.post(
    "",
    response_model=ManagementProductDetail,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(require_role(MANAGEMENT_ROLES))],
)
async def post_producto(body: ProductCreateRequest) -> ManagementProductDetail:
    async with UnitOfWork() as uow:
        return await create_product(
            uow,
            nombre=body.nombre,
            descripcion=body.descripcion,
            imagen_url=body.imagen_url,
            precio_base=body.precio_base,
            stock_cantidad=body.stock_cantidad,
            disponible=body.disponible,
            categorias=[(item.categoria_id, item.es_principal) for item in body.categorias],
            ingredientes=[(item.ingrediente_id, item.es_removible) for item in body.ingredientes],
        )


@router.put(
    "/{producto_id}",
    response_model=ManagementProductDetail,
    dependencies=[Depends(require_role(MANAGEMENT_ROLES))],
)
async def put_producto(
    body: ProductUpdateRequest,
    producto_id: int = Path(gt=0, le=INT64_MAX),
) -> ManagementProductDetail:
    async with UnitOfWork() as uow:
        return await update_product(
            uow,
            producto_id=producto_id,
            nombre=body.nombre,
            descripcion=body.descripcion,
            imagen_url=body.imagen_url,
            precio_base=body.precio_base,
            disponible=body.disponible,
            categorias=(
                [(item.categoria_id, item.es_principal) for item in body.categorias]
                if body.categorias is not None
                else None
            ),
            ingredientes=(
                [(item.ingrediente_id, item.es_removible) for item in body.ingredientes]
                if body.ingredientes is not None
                else None
            ),
        )


@router.delete(
    "/{producto_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_role(MANAGEMENT_ROLES))],
)
async def remove_producto(producto_id: int = Path(gt=0, le=INT64_MAX)) -> Response:
    async with UnitOfWork() as uow:
        await delete_product(uow, producto_id=producto_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put(
    "/{producto_id}/categorias",
    response_model=ManagementProductDetail,
    dependencies=[Depends(require_role(MANAGEMENT_ROLES))],
)
async def put_producto_categorias(
    body: ProductCategoriesReplaceRequest,
    producto_id: int = Path(gt=0, le=INT64_MAX),
) -> ManagementProductDetail:
    async with UnitOfWork() as uow:
        return await replace_product_categories(
            uow,
            producto_id=producto_id,
            categorias=[(item.categoria_id, item.es_principal) for item in body.categorias],
        )


@router.put(
    "/{producto_id}/ingredientes",
    response_model=ManagementProductDetail,
    dependencies=[Depends(require_role(MANAGEMENT_ROLES))],
)
async def put_producto_ingredientes(
    body: ProductIngredientsReplaceRequest,
    producto_id: int = Path(gt=0, le=INT64_MAX),
) -> ManagementProductDetail:
    async with UnitOfWork() as uow:
        return await replace_product_ingredients(
            uow,
            producto_id=producto_id,
            ingredientes=[(item.ingrediente_id, item.es_removible) for item in body.ingredientes],
        )


@router.patch(
    "/{producto_id}/disponibilidad",
    response_model=ManagementProductDetail,
    dependencies=[Depends(require_role(MANAGEMENT_ROLES))],
)
async def patch_producto_disponibilidad(
    body: ProductAvailabilityRequest,
    producto_id: int = Path(gt=0, le=INT64_MAX),
) -> ManagementProductDetail:
    async with UnitOfWork() as uow:
        return await set_product_availability(
            uow,
            producto_id=producto_id,
            disponible=body.disponible,
        )


@router.patch(
    "/{producto_id}/stock",
    response_model=ManagementProductDetail,
    dependencies=[Depends(require_role(MANAGEMENT_ROLES))],
)
async def patch_producto_stock(
    body: ProductStockRequest,
    producto_id: int = Path(gt=0, le=INT64_MAX),
) -> ManagementProductDetail:
    async with UnitOfWork() as uow:
        return await adjust_product_stock(
            uow,
            producto_id=producto_id,
            cantidad=body.cantidad,
            operacion=body.operacion,
        )


@gestion_router.get(
    "",
    response_model=ManagementProductListResponse,
    dependencies=[Depends(require_role(MANAGEMENT_ROLES))],
)
async def get_gestion_productos(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    categoria: int | None = Query(default=None, gt=0, le=INT64_MAX),
    busqueda: str | None = Query(default=None, max_length=100),
    precio_min: Decimal | None = Query(default=None, ge=0, max_digits=10, decimal_places=2),
    precio_max: Decimal | None = Query(default=None, ge=0, max_digits=10, decimal_places=2),
    disponible: bool | None = Query(default=None),
    incluir_eliminados: bool = Query(default=False),
    excluir_alergenos: str | None = Query(default=None),
) -> ManagementProductListResponse:
    async with UnitOfWork(readonly=True) as uow:
        return await list_products(
            uow,
            skip=skip,
            limit=limit,
            publico=False,
            categoria_id=categoria,
            busqueda=busqueda,
            precio_min=precio_min,
            precio_max=precio_max,
            disponible=disponible,
            incluir_eliminados=incluir_eliminados,
            excluir_alergenos=excluir_alergenos,
        )


@gestion_router.get(
    "/{producto_id}",
    response_model=ManagementProductDetail,
    dependencies=[Depends(require_role(MANAGEMENT_ROLES))],
)
async def get_gestion_producto(
    producto_id: int = Path(gt=0, le=INT64_MAX),
    incluir_eliminados: bool = Query(default=False),
) -> ManagementProductDetail:
    async with UnitOfWork(readonly=True) as uow:
        return await get_product(
            uow,
            producto_id=producto_id,
            publico=False,
            incluir_eliminados=incluir_eliminados,
        )
