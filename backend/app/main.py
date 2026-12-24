from __future__ import annotations

from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.openapi.utils import get_openapi
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware

from app.core.config import get_settings
from app.core.rate_limit import limiter
from app.modules.admin.router import router as admin_router
from app.modules.auth.router import router as auth_router
from app.modules.categorias.router import router as categorias_router
from app.modules.configuracion.router import router as configuracion_router
from app.modules.direcciones.router import router as direcciones_router
from app.modules.ingredientes.router import router as ingredientes_router
from app.modules.metricas.router import router as metricas_router
from app.modules.pagos.router import router as pagos_router
from app.modules.pedidos.router import router as pedidos_router
from app.modules.productos.router import router as productos_router
from app.modules.users.router import router as users_router
from app.shared.handlers import register_exception_handlers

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


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="Food Store API",
        docs_url="/docs",
        redoc_url="/redoc",
        openapi_url="/openapi.json",
        responses=VALIDATION_ERROR_RESPONSES,
    )

    app.state.limiter = limiter
    app.add_middleware(SlowAPIMiddleware)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    register_exception_handlers(app)

    @app.get("/health", include_in_schema=False)
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    api_v1 = APIRouter(prefix="/api/v1")
    api_v1.include_router(auth_router)
    api_v1.include_router(users_router)
    api_v1.include_router(admin_router)
    api_v1.include_router(configuracion_router)
    api_v1.include_router(metricas_router)
    api_v1.include_router(direcciones_router)
    api_v1.include_router(categorias_router)
    api_v1.include_router(ingredientes_router)
    api_v1.include_router(productos_router)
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

