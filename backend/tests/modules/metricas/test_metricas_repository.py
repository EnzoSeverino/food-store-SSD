from __future__ import annotations

from datetime import UTC, date, datetime
from decimal import Decimal

import pytest

from app.core.uow import UnitOfWork
from app.modules.metricas.repository import MetricasRepository
from tests.modules.metricas.conftest import (
    create_order,
    create_product,
    seed_catalogs,
    seed_user,
    update_product,
)


def _dt(year: int, month: int, day: int, hour: int = 12, minute: int = 0) -> datetime:
    return datetime(year, month, day, hour, minute, tzinfo=UTC)


async def _user(email: str = "client@example.com", **kwargs) -> int:
    return await seed_user(email=email, **kwargs)


@pytest.mark.asyncio
async def test_uow_registers_metricas_repository(db_session_factory):
    async with UnitOfWork(db_session_factory) as uow:
        assert isinstance(uow.metricas, MetricasRepository)


@pytest.mark.asyncio
async def test_resumen_ventas_uses_inclusive_business_tz_boundaries(db_session_factory):
    await seed_catalogs(session_factory=db_session_factory)
    user_id = await _user(session_factory=db_session_factory)
    product = await create_product("Milanesa", precio="10.00", session_factory=db_session_factory)
    # 2026-01-01 00:00 ART == 2026-01-01 03:00 UTC
    # 2026-02-01 00:00 ART == 2026-02-01 03:00 UTC
    before = await create_order(
        user_id,
        lines=[{"producto_id": product.id}],
        total="10.00",
        created_at=_dt(2026, 1, 1, 2, 59),
        session_factory=db_session_factory,
    )
    start = await create_order(
        user_id,
        lines=[{"producto_id": product.id}],
        total="20.00",
        created_at=_dt(2026, 1, 1, 3, 0),
        session_factory=db_session_factory,
    )
    end = await create_order(
        user_id,
        lines=[{"producto_id": product.id}],
        total="30.00",
        created_at=_dt(2026, 2, 1, 2, 59),
        session_factory=db_session_factory,
    )
    after = await create_order(
        user_id,
        lines=[{"producto_id": product.id}],
        total="40.00",
        created_at=_dt(2026, 2, 1, 3, 0),
        session_factory=db_session_factory,
    )

    async with UnitOfWork(db_session_factory) as uow:
        filtered = await uow.metricas.resumen_ventas(
            desde=date(2026, 1, 1), hasta=date(2026, 1, 31)
        )
        from_start = await uow.metricas.resumen_ventas(desde=date(2026, 1, 1))
        until_end = await uow.metricas.resumen_ventas(hasta=date(2026, 1, 31))
        unbounded = await uow.metricas.resumen_ventas()

    assert filtered == (Decimal("50.00"), 2)
    assert from_start == (Decimal("90.00"), 3)
    assert until_end == (Decimal("60.00"), 3)
    assert unbounded == (Decimal("100.00"), 4)
    assert len({before.id, start.id, end.id, after.id}) == 4


@pytest.mark.asyncio
async def test_resumen_ventas_counts_confirmed_states_and_separates_pending(
    db_session_factory,
):
    await seed_catalogs(session_factory=db_session_factory)
    user_id = await _user(session_factory=db_session_factory)
    product = await create_product("Milanesa", precio="50.00", session_factory=db_session_factory)

    for estado, total, cantidad in (
        ("PENDIENTE", "100.00", 2),
        ("CONFIRMADO", "50.00", 1),
        ("EN_PREP", "25.00", 1),
        ("EN_CAMINO", "15.00", 1),
        ("ENTREGADO", "300.00", 4),
        ("CANCELADO", "999.00", 9),
    ):
        await create_order(
            user_id,
            estado=estado,
            lines=[{"producto_id": product.id, "cantidad": cantidad}],
            total=total,
            created_at=_dt(2026, 1, 10),
            session_factory=db_session_factory,
        )

    async with UnitOfWork(db_session_factory) as uow:
        total, count = await uow.metricas.resumen_ventas()
        pend_total, pend_count = await uow.metricas.resumen_pendientes()
        ranking = await uow.metricas.productos_top(top=10)
        distribucion, distribution_total = await uow.metricas.pedidos_por_estado()
        ventas = await uow.metricas.ventas_por_granularidad("dia")

    assert (total, count) == (Decimal("390.00"), 4)
    assert (pend_total, pend_count) == (Decimal("100.00"), 1)
    assert len(ranking) == 1
    assert ranking[0].cantidad_vendida == 7
    assert ranking[0].ingreso_total == Decimal("350.00")
    assert distribucion == [
        ("PENDIENTE", 1),
        ("CONFIRMADO", 1),
        ("EN_PREP", 1),
        ("EN_CAMINO", 1),
        ("ENTREGADO", 1),
    ]
    assert distribution_total == 5
    assert len(ventas) == 1
    assert ventas[0].monto_total == Decimal("390.00")
    assert ventas[0].cantidad_pedidos == 4


@pytest.mark.asyncio
async def test_ventas_por_granularidad_uses_business_tz_day_week_and_month_buckets(db_session_factory):
    await seed_catalogs(session_factory=db_session_factory)
    user_id = await _user(session_factory=db_session_factory)
    product = await create_product("Milanesa", precio="10.00", session_factory=db_session_factory)

    for created_at, total in (
        (_dt(2026, 1, 1, 12, 0), "100.00"),  # Thu 2026-01-01 ART -> week of Mon 2025-12-29
        (_dt(2026, 1, 5, 1, 30), "50.00"),   # Sun 2026-01-04 22:30 ART -> same day/week
        (_dt(2026, 1, 5, 12, 0), "70.00"),   # Mon 2026-01-05 ART -> new week
        (_dt(2026, 2, 1, 12, 0), "30.00"),   # Sun 2026-02-01 ART -> week of Mon 2026-01-26
    ):
        await create_order(
            user_id,
            lines=[{"producto_id": product.id}],
            total=total,
            created_at=created_at,
            session_factory=db_session_factory,
        )

    async with UnitOfWork(db_session_factory) as uow:
        day = await uow.metricas.ventas_por_granularidad("dia")
        week = await uow.metricas.ventas_por_granularidad("semana")
        month = await uow.metricas.ventas_por_granularidad("mes")

    assert [(p.periodo, p.monto_total, p.cantidad_pedidos) for p in day] == [
        (date(2026, 1, 1), Decimal("100.00"), 1),
        (date(2026, 1, 4), Decimal("50.00"), 1),
        (date(2026, 1, 5), Decimal("70.00"), 1),
        (date(2026, 2, 1), Decimal("30.00"), 1),
    ]
    assert [(p.periodo, p.monto_total, p.cantidad_pedidos) for p in week] == [
        (date(2025, 12, 29), Decimal("150.00"), 2),
        (date(2026, 1, 5), Decimal("70.00"), 1),
        (date(2026, 1, 26), Decimal("30.00"), 1),
    ]
    assert [(p.periodo, p.monto_total, p.cantidad_pedidos) for p in month] == [
        (date(2026, 1, 1), Decimal("220.00"), 3),
        (date(2026, 2, 1), Decimal("30.00"), 1),
    ]


@pytest.mark.asyncio
async def test_ventas_por_granularidad_applies_range_and_cancelled_filter(db_session_factory):
    await seed_catalogs(session_factory=db_session_factory)
    user_id = await _user(session_factory=db_session_factory)
    product = await create_product("Milanesa", precio="10.00", session_factory=db_session_factory)

    await create_order(
        user_id,
        total="100.00",
        lines=[{"producto_id": product.id}],
        created_at=_dt(2026, 1, 10),
        session_factory=db_session_factory,
    )
    await create_order(
        user_id,
        estado="CANCELADO",
        total="999.00",
        lines=[{"producto_id": product.id}],
        created_at=_dt(2026, 1, 10),
        session_factory=db_session_factory,
    )
    await create_order(
        user_id,
        total="50.00",
        lines=[{"producto_id": product.id}],
        created_at=_dt(2026, 2, 10),
        session_factory=db_session_factory,
    )

    async with UnitOfWork(db_session_factory) as uow:
        filtered = await uow.metricas.ventas_por_granularidad(
            "dia", desde=date(2026, 1, 1), hasta=date(2026, 1, 31)
        )
        out_of_range = await uow.metricas.ventas_por_granularidad(
            "dia", desde=date(2025, 1, 1), hasta=date(2025, 12, 31)
        )

    assert [(p.periodo, p.monto_total, p.cantidad_pedidos) for p in filtered] == [
        (date(2026, 1, 10), Decimal("100.00"), 1)
    ]
    assert out_of_range == []


@pytest.mark.asyncio
async def test_ventas_por_granularidad_empty_dataset_returns_empty_list(db_session_factory):
    await seed_catalogs(session_factory=db_session_factory)

    async with UnitOfWork(db_session_factory) as uow:
        for granularidad in ("dia", "semana", "mes"):
            assert await uow.metricas.ventas_por_granularidad(granularidad) == []


@pytest.mark.asyncio
async def test_productos_top_ranks_by_quantity_revenue_then_product_id(db_session_factory):
    await seed_catalogs(session_factory=db_session_factory)
    user_id = await _user(session_factory=db_session_factory)
    first = await create_product("Primero", precio="20.00", session_factory=db_session_factory)
    second = await create_product("Segundo", precio="20.00", session_factory=db_session_factory)
    third = await create_product("Tercero", precio="30.00", session_factory=db_session_factory)
    fourth = await create_product("Cuarto", precio="100.00", session_factory=db_session_factory)

    await create_order(
        user_id,
        lines=[
            {"producto_id": first.id, "cantidad": 2},
            {"producto_id": second.id, "cantidad": 5},
            {"producto_id": third.id, "cantidad": 5},
            {"producto_id": fourth.id, "cantidad": 3},
        ],
        session_factory=db_session_factory,
    )
    await create_order(
        user_id,
        lines=[{"producto_id": first.id, "cantidad": 3}],
        session_factory=db_session_factory,
    )

    async with UnitOfWork(db_session_factory) as uow:
        all_items = await uow.metricas.productos_top(top=10)
        limited = await uow.metricas.productos_top(top=2)

    assert [
        (item.producto_id, item.nombre, item.cantidad_vendida, item.ingreso_total)
        for item in all_items
    ] == [
        (third.id, "Tercero", 5, Decimal("150.00")),
        (first.id, "Primero", 5, Decimal("100.00")),
        (second.id, "Segundo", 5, Decimal("100.00")),
        (fourth.id, "Cuarto", 3, Decimal("300.00")),
    ]
    assert [item.producto_id for item in limited] == [third.id, first.id]


@pytest.mark.asyncio
async def test_productos_top_uses_snapshot_revenue_current_name_and_includes_soft_deleted(
    db_session_factory,
):
    await seed_catalogs(session_factory=db_session_factory)
    user_id = await _user(session_factory=db_session_factory)
    product = await create_product("Nombre viejo", precio="100.00", session_factory=db_session_factory)
    removed = await create_product("Descontinuado", precio="10.00", session_factory=db_session_factory)

    await create_order(
        user_id,
        lines=[
            {
                "producto_id": product.id,
                "cantidad": 2,
                "nombre_snapshot": "Nombre viejo",
                "precio_snapshot": "100.00",
            },
            {"producto_id": removed.id, "cantidad": 1, "precio_snapshot": "10.00"},
        ],
        session_factory=db_session_factory,
    )
    await update_product(
        product.id,
        nombre="Nombre nuevo",
        precio="250.00",
        session_factory=db_session_factory,
    )
    await create_order(
        user_id,
        lines=[
            {
                "producto_id": product.id,
                "cantidad": 1,
                "nombre_snapshot": "Nombre nuevo",
                "precio_snapshot": "250.00",
            }
        ],
        session_factory=db_session_factory,
    )
    await update_product(product.id, nombre="Nombre actual", session_factory=db_session_factory)
    await update_product(removed.id, deleted=True, session_factory=db_session_factory)
    await create_order(
        user_id,
        estado="CANCELADO",
        lines=[{"producto_id": product.id, "cantidad": 100, "precio_snapshot": "999.00"}],
        session_factory=db_session_factory,
    )

    async with UnitOfWork(db_session_factory) as uow:
        ranking = await uow.metricas.productos_top(top=10)

    assert [
        (item.producto_id, item.nombre, item.cantidad_vendida, item.ingreso_total)
        for item in ranking
    ] == [
        (product.id, "Nombre actual", 3, Decimal("450.00")),
        (removed.id, "Descontinuado", 1, Decimal("10.00")),
    ]


@pytest.mark.asyncio
async def test_productos_top_applies_range_limit_and_empty_dataset(db_session_factory):
    await seed_catalogs(session_factory=db_session_factory)
    user_id = await _user(session_factory=db_session_factory)
    product = await create_product("Milanesa", precio="10.00", session_factory=db_session_factory)

    async with UnitOfWork(db_session_factory) as uow:
        assert await uow.metricas.productos_top(top=10) == []

    await create_order(
        user_id,
        lines=[{"producto_id": product.id, "cantidad": 1}],
        created_at=_dt(2026, 1, 10),
        session_factory=db_session_factory,
    )
    await create_order(
        user_id,
        lines=[{"producto_id": product.id, "cantidad": 2}],
        created_at=_dt(2026, 2, 10),
        session_factory=db_session_factory,
    )

    async with UnitOfWork(db_session_factory) as uow:
        in_range = await uow.metricas.productos_top(
            top=10, desde=date(2026, 1, 1), hasta=date(2026, 1, 31)
        )
        limited = await uow.metricas.productos_top(
            top=1, desde=date(2026, 2, 1), hasta=date(2026, 2, 28)
        )

    assert [(item.producto_id, item.cantidad_vendida) for item in in_range] == [(product.id, 1)]
    assert [(item.producto_id, item.cantidad_vendida) for item in limited] == [(product.id, 2)]


@pytest.mark.asyncio
async def test_pedidos_por_estado_orders_states_zero_fills_and_excludes_cancelled(
    db_session_factory,
):
    await seed_catalogs(session_factory=db_session_factory)
    user_id = await _user(session_factory=db_session_factory)
    product = await create_product("Milanesa", precio="10.00", session_factory=db_session_factory)

    await create_order(
        user_id,
        estado="PENDIENTE",
        lines=[{"producto_id": product.id}],
        created_at=_dt(2026, 1, 10),
        session_factory=db_session_factory,
    )
    await create_order(
        user_id,
        estado="PENDIENTE",
        lines=[{"producto_id": product.id}],
        created_at=_dt(2026, 1, 11),
        session_factory=db_session_factory,
    )
    await create_order(
        user_id,
        estado="ENTREGADO",
        lines=[{"producto_id": product.id}],
        created_at=_dt(2026, 1, 12),
        session_factory=db_session_factory,
    )
    for _ in range(3):
        await create_order(
            user_id,
            estado="CANCELADO",
            lines=[{"producto_id": product.id}],
            created_at=_dt(2026, 1, 12),
            session_factory=db_session_factory,
        )
    await create_order(
        user_id,
        estado="EN_PREP",
        lines=[{"producto_id": product.id}],
        created_at=_dt(2026, 2, 12),
        session_factory=db_session_factory,
    )

    async with UnitOfWork(db_session_factory) as uow:
        items, total = await uow.metricas.pedidos_por_estado(
            desde=date(2026, 1, 1), hasta=date(2026, 1, 31)
        )

    assert items == [
        ("PENDIENTE", 2),
        ("CONFIRMADO", 0),
        ("EN_PREP", 0),
        ("EN_CAMINO", 0),
        ("ENTREGADO", 1),
    ]
    assert total == 3


@pytest.mark.asyncio
async def test_pedidos_por_estado_empty_dataset_lists_all_non_cancelled_states_zeroed(
    db_session_factory,
):
    await seed_catalogs(session_factory=db_session_factory)

    async with UnitOfWork(db_session_factory) as uow:
        items, total = await uow.metricas.pedidos_por_estado()

    assert items == [
        ("PENDIENTE", 0),
        ("CONFIRMADO", 0),
        ("EN_PREP", 0),
        ("EN_CAMINO", 0),
        ("ENTREGADO", 0),
    ]
    assert total == 0


@pytest.mark.asyncio
async def test_contar_usuarios_registrados_counts_non_deleted_regardless_of_active(
    db_session_factory,
):
    await seed_catalogs(session_factory=db_session_factory)
    await seed_user(
        email="before@example.com",
        created_at=_dt(2026, 1, 1, 2, 59),
        session_factory=db_session_factory,
    )
    await seed_user(
        email="start@example.com",
        created_at=_dt(2026, 1, 1, 3, 0),
        session_factory=db_session_factory,
    )
    await seed_user(
        email="inactive@example.com",
        activo=False,
        created_at=_dt(2026, 1, 15),
        session_factory=db_session_factory,
    )
    await seed_user(
        email="deleted@example.com",
        deleted=True,
        created_at=_dt(2026, 1, 15),
        session_factory=db_session_factory,
    )
    await seed_user(
        email="end@example.com",
        created_at=datetime(2026, 2, 1, 2, 59, 59, 999999, tzinfo=UTC),
        session_factory=db_session_factory,
    )
    await seed_user(
        email="after@example.com",
        created_at=_dt(2026, 2, 1, 3, 0),
        session_factory=db_session_factory,
    )

    async with UnitOfWork(db_session_factory) as uow:
        filtered = await uow.metricas.contar_usuarios_registrados(
            desde=date(2026, 1, 1), hasta=date(2026, 1, 31)
        )
        from_start = await uow.metricas.contar_usuarios_registrados(desde=date(2026, 1, 1))
        until_end = await uow.metricas.contar_usuarios_registrados(hasta=date(2026, 1, 31))
        unbounded = await uow.metricas.contar_usuarios_registrados()

    assert filtered == 3
    assert from_start == 4
    assert until_end == 4
    assert unbounded == 5


@pytest.mark.asyncio
async def test_empty_datasets_return_zero_aggregates(db_session_factory):
    await seed_catalogs(session_factory=db_session_factory)

    async with UnitOfWork(db_session_factory) as uow:
        total, count = await uow.metricas.resumen_ventas()
        users = await uow.metricas.contar_usuarios_registrados()
        ventas = await uow.metricas.ventas_por_granularidad("dia")
        ranking = await uow.metricas.productos_top(top=10)
        distribucion, distribution_total = await uow.metricas.pedidos_por_estado()

    assert total == Decimal("0")
    assert count == 0
    assert users == 0
    assert ventas == []
    assert ranking == []
    assert [cantidad for _, cantidad in distribucion] == [0, 0, 0, 0, 0]
    assert distribution_total == 0


@pytest.mark.asyncio
async def test_resumen_pedidos_agregado_matches_individual_queries(db_session_factory):
    await seed_catalogs(session_factory=db_session_factory)
    user_id = await _user(email="agg@example.com", session_factory=db_session_factory)
    product = await create_product("Milanesa", precio="50.00", session_factory=db_session_factory)

    await create_order(
        user_id,
        estado="PENDIENTE",
        lines=[{"producto_id": product.id}],
        total="100.00",
        created_at=_dt(2026, 1, 5),
        session_factory=db_session_factory,
    )
    await create_order(
        user_id,
        estado="CONFIRMADO",
        lines=[{"producto_id": product.id}],
        total="250.50",
        created_at=_dt(2026, 1, 6),
        session_factory=db_session_factory,
    )
    await create_order(
        user_id,
        estado="ENTREGADO",
        lines=[{"producto_id": product.id}],
        total="149.50",
        created_at=_dt(2026, 1, 7),
        session_factory=db_session_factory,
    )
    await create_order(
        user_id,
        estado="CANCELADO",
        lines=[{"producto_id": product.id}],
        total="999.00",
        created_at=_dt(2026, 1, 8),
        session_factory=db_session_factory,
    )

    async with UnitOfWork(db_session_factory, readonly=True) as uow:
        total_ventas, cantidad_pedidos = await uow.metricas.resumen_ventas(
            desde=date(2026, 1, 1), hasta=date(2026, 1, 31)
        )
        pend_monto, pend_cant = await uow.metricas.resumen_pendientes(
            desde=date(2026, 1, 1), hasta=date(2026, 1, 31)
        )
        distribucion, _ = await uow.metricas.pedidos_por_estado(
            desde=date(2026, 1, 1), hasta=date(2026, 1, 31)
        )
        agg = await uow.metricas.resumen_pedidos_agregado(
            desde=date(2026, 1, 1), hasta=date(2026, 1, 31)
        )

    assert agg == (total_ventas, cantidad_pedidos, pend_monto, pend_cant, distribucion)
    assert total_ventas == Decimal("400.00")
    assert cantidad_pedidos == 2
    assert pend_monto == Decimal("100.00")
    assert pend_cant == 1
