from __future__ import annotations

from sqlalchemy.exc import IntegrityError

from app.core.uow import UnitOfWork
from app.modules.direcciones.model import DireccionEntrega
from app.modules.direcciones.repository import DireccionRepository
from app.modules.direcciones.schemas import AddressCreateRequest, AddressUpdateRequest
from app.shared.errors import ConflictError, InputValidationError, NotFoundError

NOT_FOUND = "Address not found."


def _repo(uow: UnitOfWork) -> DireccionRepository:
    return DireccionRepository(uow.session)


def _normalize_optional(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


def _normalize_payload(data: AddressCreateRequest | AddressUpdateRequest) -> dict:
    payload = data.model_dump()
    payload["piso_departamento"] = _normalize_optional(payload.get("piso_departamento"))
    # Required fields already trimmed by BaseSchema/SanitizedStr, but guard empties after sanitize.
    for field in ("calle", "numero", "ciudad", "codigo_postal"):
        value = (payload.get(field) or "").strip()
        if not value:
            raise InputValidationError(
                "Invalid address data.",
                errors=[{"field": field, "message": "This field is required."}],
            )
        payload[field] = value
    return payload


def _to_response(address: DireccionEntrega) -> dict:
    return {
        "id": address.id,
        "calle": address.calle,
        "numero": address.numero,
        "piso_departamento": address.piso_departamento,
        "ciudad": address.ciudad,
        "codigo_postal": address.codigo_postal,
        "es_principal": address.es_principal,
    }


async def _get_owned_or_404(repo: DireccionRepository, *, direccion_id: int, usuario_id: int) -> DireccionEntrega:
    address = await repo.get_for_user(direccion_id, usuario_id)
    if address is None:
        raise NotFoundError(NOT_FOUND)
    return address


async def list_addresses(uow: UnitOfWork, *, usuario_id: int) -> list[dict]:
    repo = _repo(uow)
    addresses = await repo.list_for_user(usuario_id)
    return [_to_response(address) for address in addresses]


async def create_address(uow: UnitOfWork, *, usuario_id: int, data: AddressCreateRequest) -> dict:
    repo = _repo(uow)
    await repo.lock_user_addresses(usuario_id)
    payload = _normalize_payload(data)
    is_first = not await repo.has_any_for_user(usuario_id)
    entity = DireccionEntrega(**payload, usuario_id=usuario_id, es_principal=is_first)
    try:
        created = await repo.create(entity)
        # Flush already happened in create(); commit happens at UoW exit.
    except IntegrityError as exc:
        # Race on first-address unique principal or other constraint conflict.
        raise ConflictError("Address could not be created due to a constraint conflict.") from exc
    return _to_response(created)


async def update_address(
    uow: UnitOfWork,
    *,
    usuario_id: int,
    direccion_id: int,
    data: AddressUpdateRequest,
) -> dict:
    repo = _repo(uow)
    address = await _get_owned_or_404(repo, direccion_id=direccion_id, usuario_id=usuario_id)
    payload = _normalize_payload(data)
    try:
        updated = await repo.update(address, payload)
    except IntegrityError as exc:
        raise ConflictError("Address could not be updated due to a constraint conflict.") from exc
    return _to_response(updated)


async def delete_address(uow: UnitOfWork, *, usuario_id: int, direccion_id: int) -> None:
    repo = _repo(uow)
    await repo.lock_user_addresses(usuario_id)
    address = await _get_owned_or_404(repo, direccion_id=direccion_id, usuario_id=usuario_id)
    was_principal = bool(address.es_principal)
    try:
        if was_principal:
            replacement = await repo.get_replacement_default(usuario_id, exclude_id=direccion_id)
            address.es_principal = False
            uow.session.add(address)
            await uow.session.flush()
            if replacement is not None:
                replacement.es_principal = True
                uow.session.add(replacement)
                await uow.session.flush()
        await repo.hard_delete(address)
    except IntegrityError as exc:
        raise ConflictError("Address could not be deleted due to a constraint conflict.") from exc


async def set_principal_address(uow: UnitOfWork, *, usuario_id: int, direccion_id: int) -> dict:
    repo = _repo(uow)
    await repo.lock_user_addresses(usuario_id)
    address = await _get_owned_or_404(repo, direccion_id=direccion_id, usuario_id=usuario_id)
    if not address.es_principal:
        try:
            await repo.clear_principal_for_user(usuario_id, exclude_id=address.id)
            address.es_principal = True
            uow.session.add(address)
            await uow.session.flush()
            await uow.session.refresh(address)
        except IntegrityError as exc:
            raise ConflictError("Address could not be set as principal due to a constraint conflict.") from exc
    return _to_response(address)
