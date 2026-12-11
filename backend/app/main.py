from __future__ import annotations

from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.openapi.utils import get_openapi
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware
from slowapi.util import get_remote_address

from app.core.config import get_settings
from app.shared.handlers import register_exception_handlers

limiter = Limiter(key_func=get_remote_address)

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

    api_v1 = APIRouter(prefix="/api/v1")
    # Domain routers will be registered here by future changes.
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
