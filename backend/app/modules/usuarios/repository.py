from __future__ import annotations

from collections.abc import Sequence

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.usuarios.model import Usuario, UsuarioRol
from app.shared.repositories.base import BaseRepository


class UsuarioRepository(BaseRepository[Usuario]):
    def __init__(self, session: AsyncSession):
        super().__init__(session, Usuario)

    async def get_by_email(
        self,
        email: str,
        *,
        incluir_eliminados: bool = False,
    ) -> Usuario | None:
        stmt = select(Usuario).where(Usuario.email == email)
        if not incluir_eliminados:
            stmt = stmt.where(Usuario.deleted_at.is_(None))
        result = await self.session.execute(stmt)
        return result.scalars().first()

    async def get_by_google_sub(
        self,
        google_sub: str,
        *,
        incluir_eliminados: bool = False,
    ) -> Usuario | None:
        stmt = select(Usuario).where(Usuario.google_sub == google_sub)
        if not incluir_eliminados:
            stmt = stmt.where(Usuario.deleted_at.is_(None))
        result = await self.session.execute(stmt)
        return result.scalars().first()

    async def get_roles(self, usuario_id: int) -> list[str]:
        result = await self.session.execute(
            select(UsuarioRol.rol_codigo).where(UsuarioRol.usuario_id == usuario_id)
        )
        return [row[0] for row in result.all()]

    async def get_by_ids(self, usuario_ids: Sequence[int]) -> dict[int, Usuario]:
        ids = sorted({int(usuario_id) for usuario_id in usuario_ids})
        if not ids:
            return {}
        result = await self.session.execute(select(Usuario).where(Usuario.id.in_(ids)))
        return {user.id: user for user in result.scalars().all()}
