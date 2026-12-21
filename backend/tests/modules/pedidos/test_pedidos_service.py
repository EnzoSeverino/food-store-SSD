from __future__ import annotations

import uuid
from decimal import Decimal

import pytest

from app.core.uow import UnitOfWork
from app.modules.pedidos.schemas import CrearPedidoRequest
from app.modules.pedidos.service import COSTO_ENVIO, crear_pedido
from app.shared.errors import ConflictError, InputValidationError, NotFoundError
from tests.modules.pedidos.conftest import (
    create_address,
    create_ingredient,
    create_product,
    seed_catalogs,
    seed_pedido_user,
)


def _email(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}@example.com"


@pytest.mark.asyncio
async def test_crear_pedido_persists_order_lines_snapshots_and_history(db_session_factory):
    await seed_catalogs(db_session_factory)
    user_id = await seed_pedido_user(email=_email("svc"), session_factory=db_session_factory)
    address = await create_address(user_id, session_factory=db_session_factory)
    cebolla = await create_ingredient("Cebolla", session_factory=db_session_factory)
    tomate = await create_ingredient("Tomate", session_factory=db_session_factory)
    milanesa = await create_product(
        "Milanesa",
        precio="1250.00",
        stock=5,
        ingredientes=((cebolla.id, True), (tomate.id, False)),
        session_factory=db_session_factory,
    )

    data = CrearPedidoRequest.model_validate(
        {
            "direccion_id": address.id,
            "forma_pago_codigo": " mercadopago ",
            "notas": "  Tocar timbre  ",
            "items": [
                {
                    "producto_id": milanesa.id,
                    "cantidad": 2,
                    "exclusiones": [cebolla.id, cebolla.id],
                    "nota": "  Sin cebolla ",
                    "precio_unitario": "1250.00",
                }
            ],
        }
    )

    async with UnitOfWork(db_session_factory) as uow:
        result = await crear_pedido(uow, usuario_id=user_id, data=data)

    assert result["id"] > 0
    assert result["estado_codigo"] == "PENDIENTE"
    assert result["forma_pago_codigo"] == "MERCADOPAGO"
    assert result["notas"] == "Tocar timbre"
    assert result["subtotal"] == Decimal("2500.00")
    assert result["costo_envio"] == COSTO_ENVIO
    assert result["total"] == Decimal("2550.00")
    assert result["direccion_snapshot"] == {
        "direccion_id": address.id,
        "calle": "Av. Siempre Viva",
        "numero": "742",
        "piso_departamento": "2B",
        "ciudad": "Springfield",
        "codigo_postal": "1234",
    }
    assert result["items"] == [
        {
            "producto_id": milanesa.id,
            "nombre_snapshot": "Milanesa",
            "precio_snapshot": Decimal("1250.00"),
            "cantidad": 2,
            "personalizacion": [cebolla.id],
            "nota": "Sin cebolla",
            "subtotal": Decimal("2500.00"),
        }
    ]

    async with UnitOfWork(db_session_factory) as uow:
        pedido = await uow.pedidos.get_by_id(result["id"])
        lineas = await uow.detalles_pedido.list_all()
        historial = await uow.historial_estados_pedido.list_all()

    assert pedido.usuario_id == user_id
    assert pedido.direccion_id == address.id
    assert pedido.costo_envio == Decimal("50.00")
    assert pedido.total == Decimal("2550.00")
    assert len(lineas) == 1
    assert lineas[0].pedido_id == pedido.id
    assert lineas[0].personalizacion == [cebolla.id]
    assert len(historial) == 1
    assert historial[0].pedido_id == pedido.id
    assert historial[0].estado_desde is None
    assert historial[0].estado_nuevo == "PENDIENTE"
    assert historial[0].usuario_id == user_id
    assert historial[0].motivo is None


@pytest.mark.asyncio
async def test_crear_pedido_rejects_foreign_or_missing_address(db_session_factory):
    await seed_catalogs(db_session_factory)
    owner_id = await seed_pedido_user(email=_email("owner"), session_factory=db_session_factory)
    other_id = await seed_pedido_user(email=_email("other"), session_factory=db_session_factory)
    address = await create_address(owner_id, session_factory=db_session_factory)
    product = await create_product("Pan", session_factory=db_session_factory)

    def payload(direccion_id: int) -> CrearPedidoRequest:
        return CrearPedidoRequest.model_validate(
            {
                "direccion_id": direccion_id,
                "forma_pago_codigo": "EFECTIVO",
                "items": [{"producto_id": product.id, "cantidad": 1}],
            }
        )

    async with UnitOfWork(db_session_factory) as uow:
        with pytest.raises(NotFoundError):
            await crear_pedido(uow, usuario_id=other_id, data=payload(address.id))

    async with UnitOfWork(db_session_factory) as uow:
        with pytest.raises(NotFoundError):
            await crear_pedido(uow, usuario_id=owner_id, data=payload(999_999))

    async with UnitOfWork(db_session_factory) as uow:
        assert await uow.pedidos.list_all() == []


@pytest.mark.asyncio
async def test_crear_pedido_rejects_disabled_or_unknown_payment_method(db_session_factory):
    await seed_catalogs(db_session_factory)
    user_id = await seed_pedido_user(email=_email("pay"), session_factory=db_session_factory)
    address = await create_address(user_id, session_factory=db_session_factory)
    product = await create_product("Pan", session_factory=db_session_factory)
    async with UnitOfWork(db_session_factory) as uow:
        forma = await uow.formas_pago.get_by_id("TRANSFERENCIA")
        forma.habilitado = False
        await uow.session.flush()

    for codigo, field in (("TRANSFERENCIA", "forma_pago_codigo"), ("UNKNOWN", "forma_pago_codigo")):
        data = CrearPedidoRequest.model_validate(
            {
                "direccion_id": address.id,
                "forma_pago_codigo": codigo,
                "items": [{"producto_id": product.id, "cantidad": 1}],
            }
        )
        async with UnitOfWork(db_session_factory) as uow:
            with pytest.raises(InputValidationError) as exc:
                await crear_pedido(uow, usuario_id=user_id, data=data)
            assert exc.value.errors[0]["field"] == field

    async with UnitOfWork(db_session_factory) as uow:
        assert await uow.pedidos.list_all() == []


@pytest.mark.asyncio
async def test_crear_pedido_rejects_invalid_exclusions_and_price_mismatch(db_session_factory):
    await seed_catalogs(db_session_factory)
    user_id = await seed_pedido_user(email=_email("excl"), session_factory=db_session_factory)
    address = await create_address(user_id, session_factory=db_session_factory)
    tomate = await create_ingredient("Tomate", session_factory=db_session_factory)
    ajo = await create_ingredient("Ajo", session_factory=db_session_factory)
    product = await create_product(
        "Milanesa",
        precio="1250.00",
        ingredientes=((tomate.id, False),),
        session_factory=db_session_factory,
    )

    invalid_exclusion = CrearPedidoRequest.model_validate(
        {
            "direccion_id": address.id,
            "forma_pago_codigo": "EFECTIVO",
            "items": [{"producto_id": product.id, "cantidad": 1, "exclusiones": [tomate.id, ajo.id]}],
        }
    )
    async with UnitOfWork(db_session_factory) as uow:
        with pytest.raises(InputValidationError) as exc:
            await crear_pedido(uow, usuario_id=user_id, data=invalid_exclusion)
        fields = {error["field"] for error in exc.value.errors}
        assert fields == {"items.0.exclusiones"}

    mismatch = CrearPedidoRequest.model_validate(
        {
            "direccion_id": address.id,
            "forma_pago_codigo": "EFECTIVO",
            "items": [{"producto_id": product.id, "cantidad": 1, "precio_unitario": "1000.00"}],
        }
    )
    async with UnitOfWork(db_session_factory) as uow:
        with pytest.raises(ConflictError) as exc_price:
            await crear_pedido(uow, usuario_id=user_id, data=mismatch)
        detail = str(exc_price.value.detail)
        assert "Milanesa" in detail
        assert "1000.00" in detail
        assert "1250.00" in detail

    async with UnitOfWork(db_session_factory) as uow:
        assert await uow.pedidos.list_all() == []


@pytest.mark.asyncio
async def test_crear_pedido_aggregates_duplicate_lines_stock(db_session_factory):
    await seed_catalogs(db_session_factory)
    user_id = await seed_pedido_user(email=_email("agg"), session_factory=db_session_factory)
    address = await create_address(user_id, session_factory=db_session_factory)
    product = await create_product("Pan", precio="100.00", stock=3, session_factory=db_session_factory)

    over_stock = CrearPedidoRequest.model_validate(
        {
            "direccion_id": address.id,
            "forma_pago_codigo": "EFECTIVO",
            "items": [
                {"producto_id": product.id, "cantidad": 2},
                {"producto_id": product.id, "cantidad": 2, "nota": "Integral"},
            ],
        }
    )
    async with UnitOfWork(db_session_factory) as uow:
        with pytest.raises(ConflictError) as exc:
            await crear_pedido(uow, usuario_id=user_id, data=over_stock)
        detail = str(exc.value.detail)
        assert "Pan" in detail
        assert "3" in detail

    within_stock = CrearPedidoRequest.model_validate(
        {
            "direccion_id": address.id,
            "forma_pago_codigo": "EFECTIVO",
            "items": [
                {"producto_id": product.id, "cantidad": 2},
                {"producto_id": product.id, "cantidad": 1, "nota": "Integral"},
            ],
        }
    )
    async with UnitOfWork(db_session_factory) as uow:
        result = await crear_pedido(uow, usuario_id=user_id, data=within_stock)

    assert result["subtotal"] == Decimal("300.00")
    assert result["total"] == Decimal("350.00")
    assert len(result["items"]) == 2
