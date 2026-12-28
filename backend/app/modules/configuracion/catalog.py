from __future__ import annotations

import re
from dataclasses import dataclass
from decimal import Decimal
from typing import Literal

from app.shared.sanitize import sanitize_text

ConfigTipo = Literal["decimal", "texto"]

DECIMAL_MAX = Decimal("99999999.99")
TEXT_MAX_LENGTH = 200

_DECIMAL_PATTERN = re.compile(r"^\d+(\.\d{1,2})?$", re.ASCII)

DECIMAL_ERROR = "Value must be a number between 0 and 99999999.99 with at most two decimals."
TEXT_EMPTY_ERROR = "Value must not be empty."
TEXT_TOO_LONG_ERROR = f"Value must be at most {TEXT_MAX_LENGTH} characters."


@dataclass(frozen=True)
class ConfigCatalogEntry:
    clave: str
    tipo: ConfigTipo
    default: str
    descripcion: str


CONFIG_CATALOG: dict[str, ConfigCatalogEntry] = {
    "costo_envio": ConfigCatalogEntry(
        clave="costo_envio",
        tipo="decimal",
        default="50.00",
        descripcion="Costo de envío aplicado a los pedidos.",
    ),
    "horario_atencion": ConfigCatalogEntry(
        clave="horario_atencion",
        tipo="texto",
        default="Lunes a domingo de 09:00 a 23:00",
        descripcion="Horario de atención del local.",
    ),
    "mensaje_sistema": ConfigCatalogEntry(
        clave="mensaje_sistema",
        tipo="texto",
        default="Bienvenido a Food Store",
        descripcion="Mensaje visible para los clientes.",
    ),
    "zona_entrega": ConfigCatalogEntry(
        clave="zona_entrega",
        tipo="texto",
        default="Ciudad Autónoma de Buenos Aires",
        descripcion="Zona de entrega habilitada.",
    ),
}

CONFIG_KEYS: tuple[str, ...] = tuple(CONFIG_CATALOG)
DEFAULT_COSTO_ENVIO = CONFIG_CATALOG["costo_envio"].default


def normalize_decimal(valor: str) -> str:
    cleaned = valor.strip()
    if not _DECIMAL_PATTERN.fullmatch(cleaned):
        raise ValueError(DECIMAL_ERROR)
    amount = Decimal(cleaned)
    if amount > DECIMAL_MAX:
        raise ValueError(DECIMAL_ERROR)
    return f"{amount:.2f}"


def normalize_text(valor: str) -> str:
    cleaned = sanitize_text(valor).strip()
    if not cleaned:
        raise ValueError(TEXT_EMPTY_ERROR)
    if len(cleaned) > TEXT_MAX_LENGTH:
        raise ValueError(TEXT_TOO_LONG_ERROR)
    return cleaned


def normalize_config_value(clave: str, valor: str) -> str:
    entry = CONFIG_CATALOG[clave]
    if entry.tipo == "decimal":
        return normalize_decimal(valor)
    return normalize_text(valor)
