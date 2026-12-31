from __future__ import annotations

import inspect
import logging

from fastapi import APIRouter, BackgroundTasks, Depends, Path, Request, status

from app.core.config import get_settings
from app.core.rate_limit import limiter
from app.core.uow import UnitOfWork
from app.modules.pagos.gateway import (
    MercadoPagoGateway,
    MercadoPagoNotConfiguredError,
    get_mercadopago_gateway,
)
from app.modules.pagos.schemas import (
    CrearPagoRequest,
    CrearPreferenciaRequest,
    PagoRead,
    PreferenciaPagoResponse,
)
from app.modules.pagos.service import (
    crear_pago,
    crear_preferencia_pago,
    obtener_pago,
    procesar_evento_webhook,
    registrar_evento_webhook,
    sincronizar_pago,
)
from app.modules.pagos.webhook import (
    DEFAULT_TOLERANCE_SECONDS,
    extract_notification_type,
    extract_resource_id,
    is_supported_notification,
    read_json_body,
    validate_webhook_signature,
)
from app.shared.auth import AuthenticatedUser
from app.shared.dependencies import require_role
from app.shared.schemas import INT64_MAX

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/pagos", tags=["pagos"])


@router.post("/crear", response_model=PagoRead, status_code=status.HTTP_201_CREATED)
@limiter.limit("10/minute")
async def post_crear_pago(
    request: Request,
    body: CrearPagoRequest,
    current_user: AuthenticatedUser = Depends(require_role(["CLIENT", "ADMIN"])),
    gateway: MercadoPagoGateway = Depends(get_mercadopago_gateway),
) -> PagoRead:
    return await crear_pago(UnitOfWork, gateway, actor=current_user, data=body)


@router.post(
    "/preferencia",
    response_model=PreferenciaPagoResponse,
    status_code=status.HTTP_201_CREATED,
)
@limiter.limit("10/minute")
async def post_crear_preferencia(
    request: Request,
    body: CrearPreferenciaRequest,
    current_user: AuthenticatedUser = Depends(require_role(["CLIENT", "ADMIN"])),
    gateway: MercadoPagoGateway = Depends(get_mercadopago_gateway),
) -> PreferenciaPagoResponse:
    return await crear_preferencia_pago(
        UnitOfWork, gateway, actor=current_user, pedido_id=body.pedido_id
    )


async def _resolve_webhook_gateway(request: Request) -> MercadoPagoGateway | None:
    provider = request.app.dependency_overrides.get(
        get_mercadopago_gateway, get_mercadopago_gateway
    )
    try:
        gateway = provider()
        if inspect.isawaitable(gateway):
            gateway = await gateway
        return gateway
    except MercadoPagoNotConfiguredError:
        return None


async def _process_webhook_event_in_background(
    event_id: int, gateway: MercadoPagoGateway | None = None
) -> None:
    try:
        await procesar_evento_webhook(event_id, gateway=gateway)
    except Exception:
        logger.exception("Failed to process MercadoPago webhook event %s", event_id)


@router.post("/webhook")
async def post_webhook(request: Request, background_tasks: BackgroundTasks) -> dict[str, str]:
    body = await read_json_body(request)
    resource_id = extract_resource_id(request, body)
    x_request_id = request.headers.get("x-request-id")

    validate_webhook_signature(
        x_signature=request.headers.get("x-signature"),
        x_request_id=x_request_id,
        data_id=resource_id,
        secret=get_settings().MP_WEBHOOK_SECRET,
        tolerance_seconds=DEFAULT_TOLERANCE_SECONDS,
    )

    notification_type = extract_notification_type(request, body)
    supported = is_supported_notification(resource_id, notification_type)
    if resource_id:
        async with UnitOfWork() as uow:
            event = await registrar_evento_webhook(
                uow,
                resource_id=resource_id,
                notification_type=notification_type,
                x_request_id=x_request_id,
                payload=body,
                status="pending" if supported else "ignored",
            )
            event_id = event.id
        if supported and event_id is not None:
            gateway = await _resolve_webhook_gateway(request)
            background_tasks.add_task(_process_webhook_event_in_background, event_id, gateway)

    return {"status": "ok"}


@router.post("/{pedido_id}/sincronizar", response_model=PagoRead)
@limiter.limit("20/minute")
async def post_sincronizar_pago(
    request: Request,
    pedido_id: int = Path(gt=0, le=INT64_MAX),
    current_user: AuthenticatedUser = Depends(require_role(["CLIENT", "PEDIDOS", "ADMIN"])),
    gateway: MercadoPagoGateway = Depends(get_mercadopago_gateway),
) -> PagoRead:
    return await sincronizar_pago(
        UnitOfWork, gateway, pedido_id=pedido_id, actor=current_user
    )


@router.get("/{pedido_id}", response_model=PagoRead)
async def get_pago(
    pedido_id: int = Path(gt=0, le=INT64_MAX),
    current_user: AuthenticatedUser = Depends(require_role(["CLIENT", "PEDIDOS", "ADMIN"])),
) -> PagoRead:
    async with UnitOfWork(readonly=True) as uow:
        return await obtener_pago(uow, pedido_id, current_user)
