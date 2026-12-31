from __future__ import annotations

import logging
from typing import Any

from app.core.uow import UnitOfWork
from app.modules.pagos.gateway import MercadoPagoGateway
from app.modules.pagos.model import WebhookEvent
from app.modules.pagos.services.reconciliation import _aplicar_notificacion_pago
from app.shared.models import utc_now

logger = logging.getLogger(__name__)


async def registrar_evento_webhook(
    uow: UnitOfWork,
    *,
    resource_id: str,
    notification_type: str | None,
    x_request_id: str | None,
    payload: dict[str, Any] | None,
    status: str = "pending",
    provider: str = "mercadopago",
) -> WebhookEvent:
    event = WebhookEvent(
        provider=provider,
        resource_id=resource_id[:128],
        notification_type=notification_type[:50] if notification_type else None,
        x_request_id=x_request_id[:128] if x_request_id else None,
        payload=payload,
        status=status,
        processed_at=utc_now() if status == "ignored" else None,
    )
    return await uow.webhook_events.create(event)


async def procesar_evento_webhook(
    event_id: int,
    *,
    gateway: MercadoPagoGateway | None = None,
    uow_factory=UnitOfWork,
) -> str:
    """Process a persisted webhook event durably and record its outcome."""
    async with uow_factory() as uow:
        event = await uow.webhook_events.get_for_update(event_id)
        if event is None:
            return "ignored"
        if event.status in ("processed", "ignored"):
            return event.status
        resource_id = event.resource_id
        notification_type = event.notification_type
        await uow.webhook_events.update(
            event,
            {
                "status": "processing",
                "attempts": event.attempts + 1,
            },
        )

    try:
        outcome = await _aplicar_notificacion_pago(
            resource_id,
            notification_type=notification_type,
            gateway=gateway,
            uow_factory=uow_factory,
        )
    except Exception as exc:
        logger.exception("Failed processing webhook event %s (%s)", event_id, resource_id)
        async with uow_factory() as uow:
            event = await uow.webhook_events.get_for_update(event_id)
            if event is not None:
                await uow.webhook_events.update(
                    event,
                    {
                        "status": "failed",
                        "last_error": str(exc)[:1000],
                    },
                )
        return "failed"

    async with uow_factory() as uow:
        event = await uow.webhook_events.get_for_update(event_id)
        if event is not None:
            await uow.webhook_events.update(
                event,
                {
                    "status": outcome,
                    "last_error": None,
                    "processed_at": utc_now(),
                },
            )
    return outcome


async def reprocesar_webhooks_pendientes(
    *,
    gateway: MercadoPagoGateway | None = None,
    uow_factory=UnitOfWork,
    max_attempts: int = 5,
    limit: int = 50,
) -> int:
    """Reprocess pending/failed webhook events that have remaining retry attempts."""
    async with uow_factory() as uow:
        events = await uow.webhook_events.list_retryable(max_attempts=max_attempts, limit=limit)
        event_ids = [event.id for event in events if event.id is not None]

    processed_count = 0
    for event_id in event_ids:
        outcome = await procesar_evento_webhook(
            event_id, gateway=gateway, uow_factory=uow_factory
        )
        if outcome in ("processed", "ignored"):
            processed_count += 1
    return processed_count
