from __future__ import annotations

from decimal import Decimal

import pytest

from app.core.uow import UnitOfWork
from app.modules.categorias.model import Categoria
from app.modules.ingredientes.model import Ingrediente
from app.modules.productos.model import Producto, ProductoCategoria, ProductoIngrediente
from app.shared.models import utc_now


async def create_categoria(uow: UnitOfWork, nombre: str, padre_id: int | None = None) -> Categoria:
    return await uow.categorias.create(Categoria(nombre=nombre, padre_id=padre_id))


async def create_ingrediente(uow: UnitOfWork, nombre: str, *, es_alergeno: bool = False) -> Ingrediente:
    return await uow.ingredientes.create(Ingrediente(nombre=nombre, es_alergeno=es_alergeno))


async def create_producto(
    uow: UnitOfWork,
    nombre: str,
    *,
    precio: str = "10.00",
    stock: int = 0,
    disponible: bool = True,
    deleted: bool = False,
    categorias: tuple[tuple[int, bool], ...] = (),
    ingredientes: tuple[tuple[int, bool], ...] = (),
) -> Producto:
    producto = Producto(
        nombre=nombre,
        descripcion=f"Descripcion de {nombre}",
        imagen_url="https://example.com/producto.png",
        precio_base=Decimal(precio),
        stock_cantidad=stock,
        disponible=disponible,
    )
    if deleted:
        producto.deleted_at = utc_now()
    created = await uow.productos.create(producto)
    for categoria_id, es_principal in categorias:
        await uow.producto_categorias.create(
            ProductoCategoria(producto_id=created.id, categoria_id=categoria_id, es_principal=es_principal)
        )
    for ingrediente_id, es_removible in ingredientes:
        await uow.producto_ingredientes.create(
            ProductoIngrediente(producto_id=created.id, ingrediente_id=ingrediente_id, es_removible=es_removible)
        )
    return created


@pytest.fixture
async def seeded_catalog(db_session_factory):
    """Seed categories, ingredients and products used by catalog query tests."""
    async with UnitOfWork(db_session_factory) as uow:
        bebidas = await create_categoria(uow, "Bebidas")
        gaseosas = await create_categoria(uow, "Gaseosas", padre_id=bebidas.id)
        light = await create_categoria(uow, "Light", padre_id=gaseosas.id)
        comidas = await create_categoria(uow, "Comidas")

        mani = await create_ingrediente(uow, "Mani", es_alergeno=True)
        leche = await create_ingrediente(uow, "Leche", es_alergeno=True)
        sal = await create_ingrediente(uow, "Sal", es_alergeno=False)

        agua = await create_producto(
            uow,
            "Agua Mineral",
            precio="100.00",
            stock=10,
            categorias=((gaseosas.id, True),),
            ingredientes=((sal.id, False),),
        )
        coca = await create_producto(
            uow,
            "Coca Cola",
            precio="250.50",
            stock=0,
            categorias=((light.id, True),),
            ingredientes=((leche.id, True),),
        )
        pan = await create_producto(
            uow,
            "Pan",
            precio="50.00",
            stock=5,
            categorias=((comidas.id, True),),
            ingredientes=((mani.id, True),),
        )
        oculto = await create_producto(
            uow,
            "Oculto",
            precio="10.00",
            disponible=False,
            categorias=((comidas.id, True),),
        )
        eliminado = await create_producto(
            uow,
            "Eliminado",
            precio="20.00",
            deleted=True,
            categorias=((comidas.id, True),),
        )

    return {
        "bebidas": bebidas,
        "gaseosas": gaseosas,
        "light": light,
        "comidas": comidas,
        "mani": mani,
        "leche": leche,
        "sal": sal,
        "agua": agua,
        "coca": coca,
        "pan": pan,
        "oculto": oculto,
        "eliminado": eliminado,
    }


def nombres(page) -> list[str]:
    return [p.nombre for p in page.items]


@pytest.mark.asyncio
async def test_list_catalog_public_returns_only_available_active_products(db_session_factory, seeded_catalog):
    async with UnitOfWork(db_session_factory) as uow:
        page = await uow.productos.list_catalog(publico=True)

    assert page.total == 3
    assert nombres(page) == ["Agua Mineral", "Coca Cola", "Pan"]
    assert page.skip == 0
    assert page.limit == 20


@pytest.mark.asyncio
async def test_list_catalog_public_ignores_broadening_flags(db_session_factory, seeded_catalog):
    async with UnitOfWork(db_session_factory) as uow:
        page = await uow.productos.list_catalog(
            publico=True,
            disponible=False,
            incluir_eliminados=True,
        )

    assert page.total == 3
    assert nombres(page) == ["Agua Mineral", "Coca Cola", "Pan"]


@pytest.mark.asyncio
async def test_list_catalog_management_visibility_rules(db_session_factory, seeded_catalog):
    async with UnitOfWork(db_session_factory) as uow:
        active = await uow.productos.list_catalog(publico=False)
        unavailable = await uow.productos.list_catalog(publico=False, disponible=False)
        available = await uow.productos.list_catalog(publico=False, disponible=True)
        with_deleted = await uow.productos.list_catalog(publico=False, incluir_eliminados=True)

    assert active.total == 4
    assert nombres(active) == ["Agua Mineral", "Coca Cola", "Oculto", "Pan"]

    assert unavailable.total == 1
    assert nombres(unavailable) == ["Oculto"]

    assert available.total == 3
    assert nombres(available) == ["Agua Mineral", "Coca Cola", "Pan"]

    assert with_deleted.total == 5
    assert nombres(with_deleted) == ["Agua Mineral", "Coca Cola", "Eliminado", "Oculto", "Pan"]


@pytest.mark.asyncio
async def test_list_catalog_category_filter_includes_descendants(db_session_factory, seeded_catalog):
    async with UnitOfWork(db_session_factory) as uow:
        by_root = await uow.productos.list_catalog(publico=True, categoria_id=seeded_catalog["bebidas"].id)
        by_child = await uow.productos.list_catalog(publico=True, categoria_id=seeded_catalog["gaseosas"].id)
        by_other = await uow.productos.list_catalog(publico=True, categoria_id=seeded_catalog["comidas"].id)

    assert nombres(by_root) == ["Agua Mineral", "Coca Cola"]
    assert by_root.total == 2

    assert nombres(by_child) == ["Agua Mineral", "Coca Cola"]
    assert by_child.total == 2

    assert nombres(by_other) == ["Pan"]
    assert by_other.total == 1


@pytest.mark.asyncio
async def test_list_catalog_category_filter_skips_soft_deleted_categories(db_session_factory, seeded_catalog):
    async with UnitOfWork(db_session_factory) as uow:
        gaseosas = await uow.categorias.get_by_id(seeded_catalog["gaseosas"].id)
        await uow.categorias.soft_delete(gaseosas)

    async with UnitOfWork(db_session_factory) as uow:
        by_root = await uow.productos.list_catalog(publico=True, categoria_id=seeded_catalog["bebidas"].id)

    assert nombres(by_root) == []
    assert by_root.total == 0


@pytest.mark.asyncio
async def test_list_catalog_search_is_case_insensitive(db_session_factory, seeded_catalog):
    async with UnitOfWork(db_session_factory) as uow:
        page = await uow.productos.list_catalog(publico=True, busqueda="agua")

    assert nombres(page) == ["Agua Mineral"]
    assert page.total == 1


@pytest.mark.asyncio
async def test_list_catalog_search_escapes_like_wildcards(db_session_factory, seeded_catalog):
    async with UnitOfWork(db_session_factory) as uow:
        await create_producto(uow, "100% Jugo", precio="30.00")
        await create_producto(uow, "Jugo_Verde", precio="30.00")
        await create_producto(uow, "JugoXVerde", precio="30.00")

    async with UnitOfWork(db_session_factory) as uow:
        percent = await uow.productos.list_catalog(publico=True, busqueda="%")
        underscore = await uow.productos.list_catalog(publico=True, busqueda="_")

    assert nombres(percent) == ["100% Jugo"]
    assert nombres(underscore) == ["Jugo_Verde"]


@pytest.mark.asyncio
async def test_list_catalog_search_combines_with_visibility(db_session_factory, seeded_catalog):
    async with UnitOfWork(db_session_factory) as uow:
        await create_producto(uow, "Pan integral", precio="60.00", deleted=True)

    async with UnitOfWork(db_session_factory) as uow:
        public = await uow.productos.list_catalog(publico=True, busqueda="pan")
        management = await uow.productos.list_catalog(publico=False, incluir_eliminados=True, busqueda="pan")

    assert nombres(public) == ["Pan"]
    assert nombres(management) == ["Pan", "Pan integral"]


@pytest.mark.asyncio
async def test_list_catalog_price_range_is_inclusive(db_session_factory, seeded_catalog):
    async with UnitOfWork(db_session_factory) as uow:
        page = await uow.productos.list_catalog(
            publico=True,
            precio_min=Decimal("50.00"),
            precio_max=Decimal("100.00"),
        )

    assert nombres(page) == ["Agua Mineral", "Pan"]
    assert page.total == 2


@pytest.mark.asyncio
async def test_list_catalog_excludes_products_with_listed_ingredients(db_session_factory, seeded_catalog):
    async with UnitOfWork(db_session_factory) as uow:
        excluded = await uow.productos.list_catalog(
            publico=True,
            excluir_alergeno_ids=[seeded_catalog["mani"].id],
        )
        both = await uow.productos.list_catalog(
            publico=True,
            excluir_alergeno_ids=[seeded_catalog["mani"].id, seeded_catalog["leche"].id],
        )

    assert nombres(excluded) == ["Agua Mineral", "Coca Cola"]
    assert excluded.total == 2

    assert nombres(both) == ["Agua Mineral"]
    assert both.total == 1


@pytest.mark.asyncio
async def test_list_catalog_pagination_reports_filtered_totals(db_session_factory, seeded_catalog):
    async with UnitOfWork(db_session_factory) as uow:
        first = await uow.productos.list_catalog(publico=True, skip=0, limit=1)
        second = await uow.productos.list_catalog(publico=True, skip=1, limit=1)
        filtered = await uow.productos.list_catalog(publico=True, categoria_id=seeded_catalog["bebidas"].id, skip=1, limit=1)

    assert first.total == 3
    assert nombres(first) == ["Agua Mineral"]
    assert first.skip == 0
    assert first.limit == 1

    assert second.total == 3
    assert nombres(second) == ["Coca Cola"]

    assert filtered.total == 2
    assert nombres(filtered) == ["Coca Cola"]


@pytest.mark.asyncio
async def test_list_product_categories_returns_flags_with_principal_first(db_session_factory, seeded_catalog):
    async with UnitOfWork(db_session_factory) as uow:
        producto = await create_producto(
            uow,
            "Combo",
            precio="500.00",
            categorias=(
                (seeded_catalog["comidas"].id, False),
                (seeded_catalog["bebidas"].id, True),
            ),
        )

    async with UnitOfWork(db_session_factory) as uow:
        categories = await uow.productos.list_product_categories(producto.id)

    assert categories == [
        {"id": seeded_catalog["bebidas"].id, "nombre": "Bebidas", "es_principal": True},
        {"id": seeded_catalog["comidas"].id, "nombre": "Comidas", "es_principal": False},
    ]


@pytest.mark.asyncio
async def test_replace_categories_swaps_associations(db_session_factory, seeded_catalog):
    async with UnitOfWork(db_session_factory) as uow:
        producto = await create_producto(
            uow,
            "Producto",
            precio="10.00",
            categorias=((seeded_catalog["bebidas"].id, True),),
        )
        await uow.productos.replace_categories(producto.id, [(seeded_catalog["comidas"].id, True)])
        categories = await uow.productos.list_product_categories(producto.id)

    assert categories == [{"id": seeded_catalog["comidas"].id, "nombre": "Comidas", "es_principal": True}]

    async with UnitOfWork(db_session_factory) as uow:
        by_bebidas = await uow.productos.list_catalog(publico=True, categoria_id=seeded_catalog["bebidas"].id)
        by_comidas = await uow.productos.list_catalog(publico=True, categoria_id=seeded_catalog["comidas"].id)

    assert "Producto" not in nombres(by_bebidas)
    assert "Producto" in nombres(by_comidas)


@pytest.mark.asyncio
async def test_replace_categories_with_empty_list_removes_associations(db_session_factory, seeded_catalog):
    async with UnitOfWork(db_session_factory) as uow:
        producto = await create_producto(
            uow,
            "Suelto",
            categorias=((seeded_catalog["bebidas"].id, True),),
        )
        await uow.productos.replace_categories(producto.id, [])

        assert await uow.productos.list_product_categories(producto.id) == []


@pytest.mark.asyncio
async def test_replace_ingredients_swaps_associations_and_flags(db_session_factory, seeded_catalog):
    async with UnitOfWork(db_session_factory) as uow:
        producto = await create_producto(
            uow,
            "Con ingredientes",
            ingredientes=((seeded_catalog["sal"].id, True),),
        )
        await uow.productos.replace_ingredients(
            producto.id,
            [(seeded_catalog["mani"].id, False), (seeded_catalog["leche"].id, True)],
        )
        ingredients = await uow.productos.list_product_ingredients(producto.id)

    assert ingredients == [
        {
            "id": seeded_catalog["leche"].id,
            "nombre": "Leche",
            "es_alergeno": True,
            "es_removible": True,
        },
        {
            "id": seeded_catalog["mani"].id,
            "nombre": "Mani",
            "es_alergeno": True,
            "es_removible": False,
        },
    ]


@pytest.mark.asyncio
async def test_increment_stock_applies_signed_delta(db_session_factory, seeded_catalog):
    producto_id = seeded_catalog["agua"].id  # stock 10
    async with UnitOfWork(db_session_factory) as uow:
        increased = await uow.productos.increment_stock(producto_id, 5)
        assert increased is not None
        assert increased.stock_cantidad == 15

        decreased = await uow.productos.increment_stock(producto_id, -4)
        assert decreased is not None
        assert decreased.stock_cantidad == 11

        to_zero = await uow.productos.increment_stock(producto_id, -11)
        assert to_zero is not None
        assert to_zero.stock_cantidad == 0

    async with UnitOfWork(db_session_factory) as uow:
        stored = await uow.productos.get_by_id_active(producto_id)
        assert stored.stock_cantidad == 0


@pytest.mark.asyncio
async def test_increment_stock_beyond_zero_returns_none_and_leaves_stock_unchanged(
    db_session_factory, seeded_catalog
):
    producto_id = seeded_catalog["agua"].id  # stock 10
    async with UnitOfWork(db_session_factory) as uow:
        result = await uow.productos.increment_stock(producto_id, -11)

        assert result is None
        stored = await uow.productos.get_by_id_active(producto_id)
        assert stored.stock_cantidad == 10


@pytest.mark.asyncio
async def test_set_absolute_stock_sets_value_and_rejects_negative(db_session_factory, seeded_catalog):
    producto_id = seeded_catalog["agua"].id
    async with UnitOfWork(db_session_factory) as uow:
        updated = await uow.productos.set_absolute_stock(producto_id, 7)
        assert updated is not None
        assert updated.stock_cantidad == 7

        rejected = await uow.productos.set_absolute_stock(producto_id, -1)
        assert rejected is None
        stored = await uow.productos.get_by_id_active(producto_id)
        assert stored.stock_cantidad == 7


@pytest.mark.asyncio
async def test_availability_toggle_updates_flag_and_public_visibility(db_session_factory, seeded_catalog):
    producto_id = seeded_catalog["agua"].id
    async with UnitOfWork(db_session_factory) as uow:
        hidden = await uow.productos.update_availability(producto_id, False)
        assert hidden is not None
        assert hidden.disponible is False
        assert hidden.stock_cantidad == 10
        public_after_hide = await uow.productos.list_catalog(publico=True)

    assert "Agua Mineral" not in nombres(public_after_hide)

    async with UnitOfWork(db_session_factory) as uow:
        shown = await uow.productos.update_availability(producto_id, True)
        assert shown is not None
        assert shown.disponible is True
        public_after_show = await uow.productos.list_catalog(publico=True)

    assert "Agua Mineral" in nombres(public_after_show)


@pytest.mark.asyncio
async def test_stock_and_availability_operations_ignore_missing_and_deleted_products(
    db_session_factory, seeded_catalog
):
    deleted_id = seeded_catalog["eliminado"].id
    missing_id = 999_999
    async with UnitOfWork(db_session_factory) as uow:
        assert await uow.productos.update_availability(missing_id, False) is None
        assert await uow.productos.update_availability(deleted_id, False) is None
        assert await uow.productos.increment_stock(missing_id, 1) is None
        assert await uow.productos.increment_stock(deleted_id, 1) is None
        assert await uow.productos.set_absolute_stock(missing_id, 1) is None
        assert await uow.productos.set_absolute_stock(deleted_id, 1) is None

    async with UnitOfWork(db_session_factory) as uow:
        deleted = await uow.productos.get_by_id(deleted_id, incluir_eliminados=True)
        assert deleted.disponible is True
        assert deleted.stock_cantidad == 0


@pytest.mark.asyncio
async def test_list_product_ingredients_returns_allergen_and_removable_flags(db_session_factory, seeded_catalog):
    async with UnitOfWork(db_session_factory) as uow:
        ingredients = await uow.productos.list_product_ingredients(seeded_catalog["agua"].id)

    assert ingredients == [
        {
            "id": seeded_catalog["sal"].id,
            "nombre": "Sal",
            "es_alergeno": False,
            "es_removible": False,
        }
    ]


@pytest.mark.asyncio
async def test_lock_by_ids_returns_matching_rows_including_deleted_in_id_order(db_session_factory, seeded_catalog):
    ids = [seeded_catalog["eliminado"].id, seeded_catalog["pan"].id, seeded_catalog["agua"].id]

    async with UnitOfWork(db_session_factory) as uow:
        locked = await uow.productos.lock_by_ids(ids)
        missing = await uow.productos.lock_by_ids([999_999])
        empty = await uow.productos.lock_by_ids([])

    assert [producto.id for producto in locked] == sorted(ids)
    assert {producto.nombre for producto in locked} == {"Agua Mineral", "Pan", "Eliminado"}
    assert missing == []
    assert empty == []


@pytest.mark.asyncio
async def test_removable_ingredient_ids_for_only_includes_removable_associations(db_session_factory, seeded_catalog):
    async with UnitOfWork(db_session_factory) as uow:
        mapping = await uow.productos.removable_ingredient_ids_for(
            [seeded_catalog["agua"].id, seeded_catalog["coca"].id, seeded_catalog["pan"].id, 999_999]
        )
        empty = await uow.productos.removable_ingredient_ids_for([])

    assert mapping == {
        seeded_catalog["coca"].id: {seeded_catalog["leche"].id},
        seeded_catalog["pan"].id: {seeded_catalog["mani"].id},
    }
    # Agua only has a non-removable association, so it is absent from the map.
    assert seeded_catalog["agua"].id not in mapping
    assert empty == {}


@pytest.mark.asyncio
async def test_list_catalog_window_count_handles_out_of_range_and_empty_pages(
    db_session_factory,
    seeded_catalog,
):
    async with UnitOfWork(db_session_factory, readonly=True) as uow:
        full_page = await uow.productos.list_catalog(
            skip=0,
            limit=10,
            publico=True,
            categoria_id=seeded_catalog["bebidas"].id,
        )
        out_of_range = await uow.productos.list_catalog(
            skip=999,
            limit=10,
            publico=True,
            categoria_id=seeded_catalog["bebidas"].id,
        )
        empty_match = await uow.productos.list_catalog(
            skip=0,
            limit=10,
            publico=True,
            busqueda="NoExisteProductoXYZ",
        )

    assert full_page.total > 0
    assert out_of_range.items == []
    assert out_of_range.total == full_page.total
    assert empty_match.items == []
    assert empty_match.total == 0
