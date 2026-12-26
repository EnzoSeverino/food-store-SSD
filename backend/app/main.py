from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.openapi.utils import get_openapi
from slowapi.middleware import SlowAPIASGIMiddleware

from app.core.config import get_settings
from app.core.database import check_database_ready, dispose_engine
from app.core.rate_limit import configure_limiter, limiter
from app.modules.admin.router import router as admin_router
from app.modules.auth.router import router as auth_router
from app.modules.categorias.router import router as categorias_router
from app.modules.configuracion.router import public_router as public_configuracion_router
from app.modules.configuracion.router import router as configuracion_router
from app.modules.direcciones.router import router as direcciones_router
from app.modules.ingredientes.router import router as ingredientes_router
from app.modules.metricas.router import router as metricas_router
from app.modules.pagos.router import router as pagos_router
from app.modules.pedidos.router import router as pedidos_router
from app.modules.productos.router import gestion_router as gestion_productos_router
from app.modules.productos.router import router as productos_router
from app.modules.users.router import router as users_router
from app.shared.errors import AppError
from app.shared.handlers import register_exception_handlers

logger = logging.getLogger(__name__)

ALLOWED_CORS_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]
ALLOWED_CORS_HEADERS = [
    "Authorization",
    "Content-Type",
    "Accept",
    "Idempotency-Key",
    "X-Requested-With",
]
_DOCS_PATHS = {"/docs", "/redoc", "/openapi.json", "/docs/oauth2-redirect"}

VALIDATION_ERROR_RESPONSES = {
    400: {
        "description": "Validation error",
        "content": {
            "application/problem+json": {
                "schema": {
                    "type": "object",
                    "properties": {
                        "type": {"type": "string"},
                        "title": {"type": "string"},
                        "status": {"type": "integer"},
                        "detail": {"type": "string"},
                        "instance": {"type": "string"},
                        "errors": {
                            "type": "array",
                            "items": {
                                "type": "object",
                                "properties": {
                                    "field": {"type": "string"},
                                    "message": {"type": "string"},
                                },
                                "required": ["field", "message"],
                            },
                        },
                    },
                    "required": ["type", "title", "status", "detail", "instance"],
                }
            }
        },
    }
}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    yield
    await dispose_engine()


def create_app() -> FastAPI:
    settings = get_settings()
    configure_limiter(settings)

    app = FastAPI(
        title="Food Store API",
        docs_url="/docs" if settings.docs_enabled else None,
        redoc_url="/redoc" if settings.docs_enabled else None,
        openapi_url="/openapi.json" if settings.docs_enabled else None,
        responses=VALIDATION_ERROR_RESPONSES,
        lifespan=lifespan,
    )

    app.state.limiter = limiter
    app.add_middleware(SlowAPIASGIMiddleware)

    @app.middleware("http")
    async def add_security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        if request.url.path not in _DOCS_PATHS:
            response.headers.setdefault(
                "Content-Security-Policy",
                "default-src 'none'; frame-ancestors 'none'",
            )
        if settings.ENVIRONMENT == "production":
            response.headers.setdefault(
                "Strict-Transport-Security",
                "max-age=31536000; includeSubDomains",
            )
        return response

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=ALLOWED_CORS_METHODS,
        allow_headers=ALLOWED_CORS_HEADERS,
    )

    register_exception_handlers(app)

    @app.get("/health", include_in_schema=False)
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/health/ready", include_in_schema=False)
    async def health_ready() -> dict[str, str]:
        try:
            await check_database_ready()
        except Exception as exc:
            logger.error("Readiness check failed: %s", exc)
            raise AppError(
                "Database is not ready.",
                status=503,
                title="Service Unavailable",
                type_slug="service-unavailable",
            ) from None
        return {"status": "ok", "database": "ok"}

    api_v1 = APIRouter(prefix="/api/v1")
    api_v1.include_router(auth_router)
    api_v1.include_router(users_router)
    api_v1.include_router(admin_router)
    api_v1.include_router(configuracion_router)
    api_v1.include_router(public_configuracion_router)
    api_v1.include_router(metricas_router)
    api_v1.include_router(direcciones_router)
    api_v1.include_router(categorias_router)
    api_v1.include_router(ingredientes_router)
    api_v1.include_router(productos_router)
    api_v1.include_router(gestion_productos_router)
    api_v1.include_router(pedidos_router)
    api_v1.include_router(pagos_router)
    app.include_router(api_v1)

    def custom_openapi():
        if app.openapi_schema:
            return app.openapi_schema
        schema = get_openapi(
            title=app.title,
            version=app.version,
            routes=app.routes,
            description=app.description,
        )
        for path_item in schema.get("paths", {}).values():
            for operation in path_item.values():
                if not isinstance(operation, dict):
                    continue
                responses = operation.get("responses")
                if isinstance(responses, dict) and "422" in responses:
                    # We return 400 for validation; remove FastAPI's default 422.
                    responses.pop("422", None)
                    responses.setdefault("400", VALIDATION_ERROR_RESPONSES[400])
        app.openapi_schema = schema
        return app.openapi_schema

    app.openapi = custom_openapi  # type: ignore[method-assign]

    return app


app = create_app()

