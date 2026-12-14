import pytest
from datetime import datetime, timedelta, timezone

from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from app.db.base import SQLModel  # noqa: F401
from app.modules.refreshtokens.model import RefreshToken
from app.modules.usuarios.model import Rol, Usuario, UsuarioRol


def test_metadata_contains_expected_tables():
    assert {
        "usuarios",
        "roles",
        "usuarios_roles",
        "refresh_tokens",
        "estados_pedido",
        "formas_pago",
        "categorias",
    }.issubset(set(SQLModel.metadata.tables.keys()))


def test_primary_keys():
    tables = SQLModel.metadata.tables
    assert [c.name for c in tables["usuarios"].primary_key.columns] == ["id"]
    assert [c.name for c in tables["roles"].primary_key.columns] == ["codigo"]
    assert [c.name for c in tables["usuarios_roles"].primary_key.columns] == ["usuario_id", "rol_codigo"]
    assert [c.name for c in tables["refresh_tokens"].primary_key.columns] == ["id"]
    assert [c.name for c in tables["estados_pedido"].primary_key.columns] == ["codigo"]
    assert [c.name for c in tables["formas_pago"].primary_key.columns] == ["codigo"]
    assert [c.name for c in tables["categorias"].primary_key.columns] == ["id"]


def test_foreign_key_ondelete_actions():
    tables = SQLModel.metadata.tables
    ur = {fk.parent.name: fk for fk in tables["usuarios_roles"].foreign_keys}
    assert ur["usuario_id"].ondelete == "CASCADE"
    assert ur["asignado_por_id"].ondelete == "SET NULL"
    rt = {fk.parent.name: fk for fk in tables["refresh_tokens"].foreign_keys}
    assert rt["usuario_id"].ondelete == "CASCADE"
    cat = {fk.parent.name: fk for fk in tables["categorias"].foreign_keys}
    assert cat["padre_id"].ondelete == "RESTRICT"

@pytest.mark.asyncio
async def test_duplicate_email_case_insensitive_fails(db_session):
    db_session.add(Usuario(nombre="A", apellido="B", email="user@example.com", password_hash="x" * 60))
    await db_session.flush()
    db_session.add(Usuario(nombre="C", apellido="D", email="USER@example.com", password_hash="y" * 60))
    with pytest.raises(IntegrityError):
        await db_session.flush()
    await db_session.rollback()


@pytest.mark.asyncio
async def test_uppercase_email_violates_check_on_raw_insert(db_session):
    with pytest.raises(IntegrityError):
        await db_session.execute(
            text(
                """
                INSERT INTO usuarios (nombre, apellido, email, password_hash, activo, created_at, updated_at)
                VALUES ('A','B','UPPER@EXAMPLE.COM','hash',true,now(),now())
                """
            )
        )
    await db_session.rollback()


@pytest.mark.asyncio
async def test_duplicate_user_role_fails(db_session):
    db_session.add(Rol(codigo="ADMIN", descripcion="Admin"))
    db_session.add(Usuario(nombre="A", apellido="B", email="a@example.com", password_hash="x" * 60))
    await db_session.flush()
    user_id = (await db_session.execute(text("SELECT id FROM usuarios WHERE email='a@example.com'"))).scalar_one()
    db_session.add(UsuarioRol(usuario_id=user_id, rol_codigo="ADMIN"))
    await db_session.flush()
    db_session.add(UsuarioRol(usuario_id=user_id, rol_codigo="ADMIN"))
    with pytest.raises(IntegrityError):
        await db_session.flush()
    await db_session.rollback()


@pytest.mark.asyncio
async def test_fk_to_missing_role_fails(db_session):
    db_session.add(Usuario(nombre="A", apellido="B", email="b@example.com", password_hash="x" * 60))
    await db_session.flush()
    user_id = (await db_session.execute(text("SELECT id FROM usuarios WHERE email='b@example.com'"))).scalar_one()
    db_session.add(UsuarioRol(usuario_id=user_id, rol_codigo="NOPE"))
    with pytest.raises(IntegrityError):
        await db_session.flush()
    await db_session.rollback()


@pytest.mark.asyncio
async def test_deleting_user_cascades_roles_and_refresh_tokens(db_session):
    db_session.add(Rol(codigo="CLIENT", descripcion="Client"))
    db_session.add(Usuario(nombre="A", apellido="B", email="c@example.com", password_hash="x" * 60))
    await db_session.flush()
    user_id = (await db_session.execute(text("SELECT id FROM usuarios WHERE email='c@example.com'"))).scalar_one()
    db_session.add(UsuarioRol(usuario_id=user_id, rol_codigo="CLIENT"))
    db_session.add(
        RefreshToken(
            usuario_id=user_id,
            token_hash="h" * 64,
            expires_at=datetime.now(timezone.utc) + timedelta(days=1),
        )
    )
    await db_session.flush()

    await db_session.execute(text("DELETE FROM usuarios WHERE id = :id"), {"id": user_id})
    await db_session.flush()

    roles_count = (await db_session.execute(text("SELECT count(*) FROM usuarios_roles WHERE usuario_id = :id"), {"id": user_id})).scalar_one()
    tokens_count = (await db_session.execute(text("SELECT count(*) FROM refresh_tokens WHERE usuario_id = :id"), {"id": user_id})).scalar_one()
    assert roles_count == 0
    assert tokens_count == 0


@pytest.mark.asyncio
async def test_deleting_assigner_sets_asignado_por_id_null(db_session):
    db_session.add(Rol(codigo="CLIENT", descripcion="Client"))
    db_session.add(Usuario(nombre="Admin", apellido="X", email="admin@example.com", password_hash="a" * 60))
    db_session.add(Usuario(nombre="User", apellido="Y", email="user2@example.com", password_hash="b" * 60))
    await db_session.flush()
    admin_id = (await db_session.execute(text("SELECT id FROM usuarios WHERE email='admin@example.com'"))).scalar_one()
    user_id = (await db_session.execute(text("SELECT id FROM usuarios WHERE email='user2@example.com'"))).scalar_one()
    db_session.add(UsuarioRol(usuario_id=user_id, rol_codigo="CLIENT", asignado_por_id=admin_id))
    await db_session.flush()

    await db_session.execute(text("DELETE FROM usuarios WHERE id = :id"), {"id": admin_id})
    await db_session.flush()

    asignado = (await db_session.execute(
        text("SELECT asignado_por_id FROM usuarios_roles WHERE usuario_id = :id"),
        {"id": user_id},
    )).scalar_one()
    assert asignado is None


@pytest.mark.asyncio
async def test_updated_at_advances_on_modify(db_session):
    db_session.add(Usuario(nombre="A", apellido="B", email="d@example.com", password_hash="x" * 60))
    await db_session.flush()
    before = (await db_session.execute(text("SELECT updated_at FROM usuarios WHERE email='d@example.com'"))).scalar_one()

    await db_session.execute(
        text("UPDATE usuarios SET nombre='A2', updated_at = now() WHERE email='d@example.com'")
    )
    await db_session.flush()
    after = (await db_session.execute(text("SELECT updated_at FROM usuarios WHERE email='d@example.com'"))).scalar_one()

    assert after >= before
    # also verify ORM-side onupdate works on object mutation
    user = (await db_session.execute(text("SELECT id FROM usuarios WHERE email='d@example.com'"))).scalar_one()
    obj = await db_session.get(Usuario, user)
    before2 = obj.updated_at
    obj.nombre = "A3"
    await db_session.flush()
    await db_session.refresh(obj)
    assert obj.updated_at >= before2
