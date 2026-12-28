from __future__ import annotations

from datetime import datetime
from decimal import ROUND_HALF_UP, Decimal
from typing import Literal

from pydantic import Field, field_serializer, field_validator

from app.modules.pagos.schemas import PagoRead
from app.shared.schemas import BaseSchema, SanitizedStr, StrictIntField


def money(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def serialize_money(value: Decimal) -> float:
    return float(money(value))


CANTIDAD_MAX = 1000


class ItemPedidoRequest(BaseSchema):
    producto_id: StrictIntField = Field(gt=0)
    cantidad: StrictIntField = Field(ge=1, le=CANTIDAD_MAX)
    exclusiones: list[StrictIntField] = Field(default_factory=list)
    nota: SanitizedStr | None = Field(default=None, max_length=200)
    precio_unitario: Decimal | None = Field(default=None, ge=0, max_digits=10, decimal_places=2)


class CrearPedidoRequest(BaseSchema):
    direccion_id: StrictIntField = Field(gt=0)
    forma_pago_codigo: SanitizedStr = Field(min_length=1, max_length=30)
    notas: SanitizedStr | None = Field(default=None, max_length=500)
    items: list[ItemPedidoRequest] = Field(min_length=1, max_length=100)


class DireccionSnapshot(BaseSchema):
    direccion_id: int
    calle: str
    numero: str
    piso_departamento: str | None = None
    ciudad: str
    codigo_postal: str


class DetallePedidoRead(BaseSchema):
    producto_id: int
    nombre_snapshot: str
    precio_snapshot: Decimal
    cantidad: int
    personalizacion: list[int] = Field(default_factory=list)
    nota: str | None = None
    subtotal: Decimal

    @field_serializer("precio_snapshot", "subtotal")
    def serialize_decimals(self, value: Decimal) -> float:
        return serialize_money(value)


class PedidoCreateResponse(BaseSchema):
    id: int
    estado_codigo: str
    forma_pago_codigo: str
    subtotal: Decimal
    costo_envio: Decimal
    total: Decimal
    notas: str | None = None
    direccion_snapshot: DireccionSnapshot
    items: list[DetallePedidoRead]
    created_at: datetime

    @field_serializer("subtotal", "costo_envio", "total")
    def serialize_decimals(self, value: Decimal) -> float:
        return serialize_money(value)


EstadoPedidoCodigo = Literal["PENDIENTE", "CONFIRMADO", "EN_PREP", "EN_CAMINO", "ENTREGADO", "CANCELADO"]


class AvanzarEstadoRequest(BaseSchema):
    nuevo_estado: EstadoPedidoCodigo
    motivo: SanitizedStr | None = Field(default=None, max_length=500)

    @field_validator("nuevo_estado", mode="before")
    @classmethod
    def normalize_nuevo_estado(cls, value):
        if isinstance(value, str):
            return value.strip().upper()
        return value


class PedidoEstadoResponse(BaseSchema):
    id: int
    estado_codigo: str
    total: Decimal
    created_at: datetime
    updated_at: datetime

    @field_serializer("total")
    def serialize_total(self, value: Decimal) -> float:
        return serialize_money(value)


class PedidoListItem(BaseSchema):
    id: int
    estado_codigo: str
    total: Decimal
    created_at: datetime
    cantidad_items: int
    cliente_nombre: str

    @field_serializer("total")
    def serialize_total(self, value: Decimal) -> float:
        return serialize_money(value)


class PedidoListResponse(BaseSchema):
    items: list[PedidoListItem]
    total: int
    skip: int
    limit: int


class HistorialRead(BaseSchema):
    id: int
    pedido_id: int
    estado_desde: str | None
    estado_nuevo: str
    usuario_id: int | None
    actor: str
    motivo: str | None = None
    created_at: datetime


class ExclusionIngredienteRead(BaseSchema):
    ingrediente_id: int
    nombre: str


class DetallePedidoDetailRead(BaseSchema):
    producto_id: int
    nombre_snapshot: str
    precio_snapshot: Decimal
    cantidad: int
    personalizacion: list[int] = Field(default_factory=list)
    exclusiones: list[ExclusionIngredienteRead] = Field(default_factory=list)
    nota: str | None = None
    subtotal: Decimal

    @field_serializer("precio_snapshot", "subtotal")
    def serialize_decimals(self, value: Decimal) -> float:
        return serialize_money(value)


class ClientePedidoRead(BaseSchema):
    id: int
    nombre: str
    apellido: str
    email: str


class PedidoDetailResponse(BaseSchema):
    id: int
    estado_codigo: str
    forma_pago_codigo: str
    notas: str | None = None
    direccion_snapshot: DireccionSnapshot
    cliente: ClientePedidoRead
    items: list[DetallePedidoDetailRead]
    historial: list[HistorialRead]
    subtotal: Decimal
    costo_envio: Decimal
    total: Decimal
    pago: PagoRead | None = None
    created_at: datetime
    updated_at: datetime

    @field_serializer("subtotal", "costo_envio", "total")
    def serialize_decimals(self, value: Decimal) -> float:
        return serialize_money(value)


class ValidarItemRequest(BaseSchema):
    producto_id: StrictIntField = Field(gt=0)
    cantidad: StrictIntField = Field(ge=1, le=CANTIDAD_MAX)
    exclusiones: list[StrictIntField] = Field(default_factory=list)
    precio_unitario: Decimal = Field(ge=0, max_digits=10, decimal_places=2)


class ValidarPedidoRequest(BaseSchema):
    items: list[ValidarItemRequest] = Field(min_length=1, max_length=100)


class ProblemaValidacion(BaseSchema):
    producto_id: int
    nombre: str | None = None
    codigo: Literal[
        "no_encontrado",
        "eliminado",
        "no_disponible",
        "stock_insuficiente",
        "exclusion_invalida",
    ]
    cantidad_solicitada: int
    stock_disponible: int | None = None


class CambioPrecio(BaseSchema):
    producto_id: int
    nombre: str
    precio_carrito: Decimal
    precio_actual: Decimal

    @field_serializer("precio_carrito", "precio_actual")
    def serialize_decimals(self, value: Decimal) -> float:
        return serialize_money(value)


class ValidacionPedidoResponse(BaseSchema):
    valido: bool
    cambios_precio: list[CambioPrecio]
    problemas: list[ProblemaValidacion]
    subtotal: Decimal
    costo_envio: Decimal
    total: Decimal

    @field_serializer("subtotal", "costo_envio", "total")
    def serialize_decimals(self, value: Decimal) -> float:
        return serialize_money(value)
