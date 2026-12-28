import pytest

from app.core.config import get_settings
from app.core.security import decode_token, verify_password
from app.core.uow import UnitOfWork
from app.modules.auth import service as auth_service
from app.modules.auth.schemas import RegisterRequest
from app.modules.auth.service import (
    CLIENT_ROLE,
    authenticate_user,
    build_token_response,
    build_user_response,
    issue_session_tokens,
    register_user,
)
from app.modules.usuarios.model import Rol, Usuario
from app.shared.errors import ConflictError, ForbiddenError, UnauthorizedError
from tests.support import TEST_PASSWORD_HASH

pytestmark = pytest.mark.usefixtures("clean_tables")


def _set_env(monkeypatch, database_url: str) -> None:
    monkeypatch.setenv("DATABASE_URL", database_url)
    monkeypatch.setenv("SECRET_KEY", "s" * 64)
    monkeypatch.setenv("CORS_ORIGINS", "http://localhost:5173")
    monkeypatch.setenv("ACCESS_TOKEN_EXPIRE_MINUTES", "30")
    monkeypatch.setenv("REFRESH_TOKEN_EXPIRE_DAYS", "7")
    get_settings.cache_clear()


async def _seed_role(codigo: str = CLIENT_ROLE) -> None:
    async with UnitOfWork() as uow:
        await uow.roles.create(Rol(codigo=codigo, descripcion=codigo))


def _register_request(**overrides) -> RegisterRequest:
    data = {
        "nombre": "Ada",
        "apellido": "Lovelace",
        "email": "ada@example.com",
        "password": "Secret123",
    }
    data.update(overrides)
    return RegisterRequest(**data)


@pytest.mark.asyncio
async def test_register_persists_a_bcrypt_hash_and_the_client_role(monkeypatch, settings):
    _set_env(monkeypatch, settings.TEST_DATABASE_URL)
    await _seed_role()

    async with UnitOfWork() as uow:
        user, roles = await register_user(uow, _register_request())

    assert roles == [CLIENT_ROLE]
    assert user.id is not None
    assert user.password_hash != "Secret123"
    assert verify_password("Secret123", user.password_hash) is True

    async with UnitOfWork() as uow:
        stored = await uow.usuarios.get_by_id(user.id)
        user_roles = await auth_service.get_user_roles(uow, user.id)
    assert stored.password_hash == user.password_hash
    assert user_roles == [CLIENT_ROLE]


@pytest.mark.asyncio
async def test_register_rejects_a_duplicated_email(monkeypatch, settings):
    _set_env(monkeypatch, settings.TEST_DATABASE_URL)
    await _seed_role()

    async with UnitOfWork() as uow:
        await register_user(uow, _register_request())

    async with UnitOfWork() as uow:
        with pytest.raises(ConflictError):
            await register_user(uow, _register_request(nombre="Grace", email="ada@example.com"))

    async with UnitOfWork() as uow:
        assert await uow.usuarios.count(incluir_eliminados=True) == 1


@pytest.mark.asyncio
async def test_register_rejects_an_email_of_a_soft_deleted_user(monkeypatch, settings):
    _set_env(monkeypatch, settings.TEST_DATABASE_URL)
    await _seed_role()

    async with UnitOfWork() as uow:
        user, _ = await register_user(uow, _register_request())

    async with UnitOfWork() as uow:
        stored = await uow.usuarios.get_by_id(user.id)
        await uow.usuarios.soft_delete(stored)

    async with UnitOfWork() as uow:
        with pytest.raises(ConflictError):
            await register_user(uow, _register_request())

    async with UnitOfWork() as uow:
        assert await uow.usuarios.count(incluir_eliminados=True) == 1


@pytest.mark.asyncio
async def test_login_returns_the_user_and_its_current_roles(monkeypatch, settings):
    _set_env(monkeypatch, settings.TEST_DATABASE_URL)
    await _seed_role()

    async with UnitOfWork() as uow:
        user, _ = await register_user(uow, _register_request())

    async with UnitOfWork() as uow:
        authenticated = await authenticate_user(uow, email="ada@example.com", password="Secret123")

    assert authenticated.user.id == user.id
    assert authenticated.roles == [CLIENT_ROLE]


@pytest.mark.asyncio
async def test_login_rejects_a_deactivated_account_after_password_verification(monkeypatch, settings):
    _set_env(monkeypatch, settings.TEST_DATABASE_URL)
    await _seed_role()

    async with UnitOfWork() as uow:
        user, _ = await register_user(uow, _register_request())
    async with UnitOfWork() as uow:
        stored = await uow.usuarios.get_by_id(user.id)
        await uow.usuarios.update(stored, {"activo": False})

    async with UnitOfWork() as uow:
        with pytest.raises(ForbiddenError) as excinfo:
            await authenticate_user(uow, email="ada@example.com", password="Secret123")

    assert excinfo.value.status == 403
    assert excinfo.value.detail == "Cuenta desactivada"


@pytest.mark.asyncio
async def test_wrong_password_on_deactivated_account_stays_unauthorized(monkeypatch, settings):
    _set_env(monkeypatch, settings.TEST_DATABASE_URL)
    await _seed_role()

    async with UnitOfWork() as uow:
        user, _ = await register_user(uow, _register_request())
    async with UnitOfWork() as uow:
        stored = await uow.usuarios.get_by_id(user.id)
        await uow.usuarios.update(stored, {"activo": False})

    async with UnitOfWork() as uow:
        with pytest.raises(UnauthorizedError) as excinfo:
            await authenticate_user(uow, email="ada@example.com", password="Wrong123")

    assert excinfo.value.status == 401
    assert excinfo.value.detail == auth_service.INVALID_CREDENTIALS_DETAIL


@pytest.mark.asyncio
async def test_unknown_email_and_wrong_password_share_the_same_error(monkeypatch, settings):
    _set_env(monkeypatch, settings.TEST_DATABASE_URL)
    await _seed_role()

    async with UnitOfWork() as uow:
        await register_user(uow, _register_request())

    async with UnitOfWork() as uow:
        with pytest.raises(UnauthorizedError) as wrong_password:
            await authenticate_user(uow, email="ada@example.com", password="Wrong123")

    async with UnitOfWork() as uow:
        with pytest.raises(UnauthorizedError) as unknown_email:
            await authenticate_user(uow, email="nobody@example.com", password="Secret123")

    assert str(wrong_password.value) == str(unknown_email.value)
    assert wrong_password.value.status == unknown_email.value.status == 401
    assert wrong_password.value.detail == unknown_email.value.detail


@pytest.mark.asyncio
async def test_unknown_email_still_runs_a_password_verification(monkeypatch, settings):
    _set_env(monkeypatch, settings.TEST_DATABASE_URL)

    calls: list[tuple[str, str]] = []
    real_verify = auth_service.verify_password_async

    async def spy(password: str, password_hash: str) -> bool:
        calls.append((password, password_hash))
        return await real_verify(password, password_hash)

    monkeypatch.setattr(auth_service, "verify_password_async", spy)

    async with UnitOfWork() as uow:
        with pytest.raises(UnauthorizedError):
            await authenticate_user(uow, email="nobody@example.com", password="Secret123")

    assert calls == [("Secret123", auth_service.DUMMY_PASSWORD_HASH)]


@pytest.mark.asyncio
async def test_issue_session_tokens_returns_access_and_refresh_tokens(monkeypatch, settings):
    _set_env(monkeypatch, settings.TEST_DATABASE_URL)

    async with UnitOfWork() as uow:
        user = await uow.usuarios.create(
            Usuario(
                nombre="Ada",
                apellido="Lovelace",
                email="ada@example.com",
                password_hash=TEST_PASSWORD_HASH,
            )
        )

    async with UnitOfWork() as uow:
        tokens, raw_refresh = await issue_session_tokens(uow, user=user, roles=[CLIENT_ROLE])

    assert tokens.token_type == "bearer"
    assert tokens.expires_in == 1800
    assert "refresh_token" not in tokens.model_dump()
    assert raw_refresh != ""
    payload = decode_token(tokens.access_token)
    assert payload["sub"] == str(user.id)
    assert payload["email"] == "ada@example.com"
    assert payload["roles"] == [CLIENT_ROLE]


@pytest.mark.asyncio
async def test_soft_deleted_user_runs_dummy_verify_and_stays_unauthorized(monkeypatch, settings):
    _set_env(monkeypatch, settings.TEST_DATABASE_URL)
    await _seed_role()

    async with UnitOfWork() as uow:
        user, _ = await register_user(uow, _register_request())
    async with UnitOfWork() as uow:
        stored = await uow.usuarios.get_by_id(user.id)
        await uow.usuarios.soft_delete(stored)

    calls: list[tuple[str, str]] = []
    real_verify = auth_service.verify_password_async

    async def spy(password: str, password_hash: str) -> bool:
        calls.append((password, password_hash))
        return await real_verify(password, password_hash)

    monkeypatch.setattr(auth_service, "verify_password_async", spy)

    async with UnitOfWork() as uow:
        with pytest.raises(UnauthorizedError) as excinfo:
            await authenticate_user(uow, email="ada@example.com", password="Secret123")

    assert excinfo.value.status == 401
    assert excinfo.value.detail == auth_service.INVALID_CREDENTIALS_DETAIL
    assert calls == [("Secret123", auth_service.DUMMY_PASSWORD_HASH)]


@pytest.mark.asyncio
async def test_build_token_response_reuses_refresh_token_without_persisting_extra(monkeypatch, settings):
    _set_env(monkeypatch, settings.TEST_DATABASE_URL)

    async with UnitOfWork() as uow:
        user = await uow.usuarios.create(
            Usuario(
                nombre="Ada",
                apellido="Lovelace",
                email="reuse@example.com",
                password_hash=TEST_PASSWORD_HASH,
            )
        )

    tokens = build_token_response(user=user, roles=[CLIENT_ROLE])
    assert "refresh_token" not in tokens.model_dump()
    payload = decode_token(tokens.access_token)
    assert payload["sub"] == str(user.id)
    assert payload["roles"] == [CLIENT_ROLE]
    assert "iat" in payload and "jti" in payload and "iss" in payload and "aud" in payload


@pytest.mark.asyncio
async def test_user_response_exposes_roles_and_no_password_hash(monkeypatch, settings):
    _set_env(monkeypatch, settings.TEST_DATABASE_URL)
    await _seed_role()

    async with UnitOfWork() as uow:
        user, roles = await register_user(uow, _register_request())
        response = build_user_response(user, roles)

    assert response.id == user.id
    assert response.roles == [CLIENT_ROLE]
    assert "password_hash" not in response.model_dump()
