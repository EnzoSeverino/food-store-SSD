from __future__ import annotations

from collections.abc import Sequence
from datetime import UTC
from typing import Any, Generic, TypeVar

from sqlalchemy import Select, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import SQLModel

from app.shared.pagination import Page

T = TypeVar("T", bound=SQLModel)


class BaseRepository(Generic[T]):
    def __init__(self, session: AsyncSession, model: type[T]):
        self.session = session
        self.model = model

    @property
    def _has_soft_delete(self) -> bool:
        return hasattr(self.model, "deleted_at")

    def _base_select(self, *, incluir_eliminados: bool = False) -> Select[tuple[T]]:
        stmt = select(self.model)
        if self._has_soft_delete and not incluir_eliminados:
            stmt = stmt.where(getattr(self.model, "deleted_at").is_(None))
        return stmt

    def _single_pk(self):
        pk_cols = list(self.model.__table__.primary_key.columns)
        if len(pk_cols) != 1:
            raise NotImplementedError(f"{self.model.__name__} requires a single-column primary key for this operation")
        return pk_cols[0]

    async def get_by_id(self, entity_id: Any, *, incluir_eliminados: bool = False) -> T | None:
        pk = self._single_pk()
        stmt = self._base_select(incluir_eliminados=incluir_eliminados).where(pk == entity_id)
        result = await self.session.execute(stmt)
        return result.scalars().first()

    async def list_all(self, *, incluir_eliminados: bool = False) -> list[T]:
        stmt = self._base_select(incluir_eliminados=incluir_eliminados)
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def count(self, *, incluir_eliminados: bool = False, filters: list[Any] | None = None) -> int:
        stmt = select(func.count()).select_from(self.model)
        if self._has_soft_delete and not incluir_eliminados:
            stmt = stmt.where(getattr(self.model, "deleted_at").is_(None))
        for condition in filters or []:
            stmt = stmt.where(condition)
        result = await self.session.execute(stmt)
        return int(result.scalar_one())

    async def paginate(
        self,
        *,
        skip: int = 0,
        limit: int = 20,
        incluir_eliminados: bool = False,
        filters: list[Any] | None = None,
        order_by: Sequence[Any] | None = None,
    ) -> Page[T]:
        stmt = self._base_select(incluir_eliminados=incluir_eliminados)
        for condition in filters or []:
            stmt = stmt.where(condition)
        total = await self.count(incluir_eliminados=incluir_eliminados, filters=filters)
        if order_by is not None:
            stmt = stmt.order_by(*order_by)
        else:
            pk_cols = list(self.model.__table__.primary_key.columns)
            stmt = stmt.order_by(*(col.asc() for col in pk_cols))
        stmt = stmt.offset(skip).limit(limit)
        result = await self.session.execute(stmt)
        items = list(result.scalars().all())
        return Page[T](items=items, total=total, skip=skip, limit=limit)

    async def create(self, entity: T) -> T:
        self.session.add(entity)
        await self.session.flush()
        await self.session.refresh(entity)
        return entity

    async def update(self, entity: T, data: dict[str, Any]) -> T:
        for key, value in data.items():
            setattr(entity, key, value)
        self.session.add(entity)
        await self.session.flush()
        await self.session.refresh(entity)
        return entity

    async def soft_delete(self, entity: T) -> T:
        if not self._has_soft_delete:
            raise AttributeError(f"{self.model.__name__} does not support soft delete")
        from datetime import datetime

        entity.deleted_at = datetime.now(UTC)  # type: ignore[attr-defined]
        self.session.add(entity)
        await self.session.flush()
        await self.session.refresh(entity)
        return entity

    async def hard_delete(self, entity: T) -> None:
        await self.session.delete(entity)
        await self.session.flush()
