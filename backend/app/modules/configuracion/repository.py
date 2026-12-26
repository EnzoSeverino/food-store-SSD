from __future__ import annotations

from collections.abc import Mapping, Sequence
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.configuracion.model import Configuracion
from app.shared.models import utc_now


class ConfiguracionRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def list_all(self) -> list[Configuracion]:
        result = await self.session.execute(
            select(Configuracion).order_by(Configuracion.clave)
        )
        return list(result.scalars().all())

    async def get(self, clave: str) -> Configuracion | None:
        return await self.session.get(Configuracion, clave)

    async def lock_existing(self, claves: Sequence[str]) -> dict[str, Configuracion]:
        claves_lista = list(claves)
        if not claves_lista:
            return {}
        result = await self.session.execute(
            select(Configuracion)
            .where(Configuracion.clave.in_(claves_lista))
            .order_by(Configuracion.clave)
            .with_for_update()
        )
        return {row.clave: row for row in result.scalars().all()}

    async def upsert(
        self,
        clave: str,
        valor: str,
        *,
        actor_id: int | None,
        actualizado_en: datetime | None = None,
    ) -> None:
        timestamp = actualizado_en or utc_now()
        stmt = pg_insert(Configuracion).values(
            clave=clave,
            valor=valor,
            actualizado_por_id=actor_id,
            actualizado_en=timestamp,
        )
        stmt = stmt.on_conflict_do_update(
            index_elements=[Configuracion.clave],
            set_={
                "valor": stmt.excluded.valor,
                "actualizado_por_id": stmt.excluded.actualizado_por_id,
                "actualizado_en": stmt.excluded.actualizado_en,
            },
        )
        await self.session.execute(stmt)

    async def apply_changes(
        self,
        cambios: Mapping[str, str],
        *,
        actor_id: int | None,
        actualizado_en: datetime | None = None,
    ) -> dict[str, Configuracion]:
        if not cambios:
            return {}
        timestamp = actualizado_en or utc_now()
        existentes = await self.lock_existing(list(cambios))
        updated: dict[str, Configuracion] = {}
        for clave in sorted(cambios):
            valor = cambios[clave]
            row = existentes.get(clave)
            if row is None:
                stmt = (
                    pg_insert(Configuracion)
                    .values(
                        clave=clave,
                        valor=valor,
                        actualizado_por_id=actor_id,
                        actualizado_en=timestamp,
                    )
                    .on_conflict_do_update(
                        index_elements=[Configuracion.clave],
                        set_={
                            "valor": valor,
                            "actualizado_por_id": actor_id,
                            "actualizado_en": timestamp,
                        },
                    )
                    .returning(Configuracion)
                )
                row = (await self.session.execute(stmt)).scalar_one()
                updated[clave] = row
                continue
            row.valor = valor
            row.actualizado_por_id = actor_id
            row.actualizado_en = timestamp
            self.session.add(row)
            updated[clave] = row
        await self.session.flush()
        return updated
