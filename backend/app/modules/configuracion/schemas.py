from __future__ import annotations

from datetime import datetime

from pydantic import Field

from app.modules.configuracion.catalog import ConfigTipo
from app.shared.schemas import BaseSchema


class ConfiguracionItemUpdate(BaseSchema):
    clave: str = Field(min_length=1, max_length=50)
    valor: str = Field(max_length=255)


class ActualizarConfiguracionRequest(BaseSchema):
    items: list[ConfiguracionItemUpdate] = Field(min_length=1)


class ConfiguracionItemRead(BaseSchema):
    clave: str
    valor: str
    tipo: ConfigTipo
    actualizado_por_id: int | None
    actualizado_por: str | None
    actualizado_en: datetime | None


class ConfiguracionListResponse(BaseSchema):
    items: list[ConfiguracionItemRead]
