from __future__ import annotations

from collections.abc import Sequence

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.usuarios.model import Usuario, UsuarioRol

_ADMIN_GUARD_ADVISORY_LOCK_KEY = 4_815_162_342


def _escape_like_term(term: str) -> str:
    """Escape LIKE wildcard characters so the search term is matched literally."""
    return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


class AdminUsuarioRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def listar(
        self,
        *,
        skip: int = 0,
        limit: int = 20,
        busqueda: str | None = None,
        rol: str | None = None,
    ) -> tuple[list[Usuario], dict[int, list[str]], int]:
        conditions = [Usuario.deleted_at.is_(None)]

        if rol is not None:
            conditions.append(
                Usuario.id.in_(select(UsuarioRol.usuario_id).where(UsuarioRol.rol_codigo == rol))
            )

        if busqueda and busqueda.strip():
            pattern = f"%{_escape_like_term(busqueda.strip())}%"
            conditions.append(
                or_(
                    Usuario.nombre.ilike(pattern, escape="\\"),
                    Usuario.apellido.ilike(pattern, escape="\\"),
                    Usuario.email.ilike(pattern, escape="\\"),
                )
            )

        total_stmt = select(func.count()).select_from(Usuario).where(*conditions)
        total = int((await self.session.execute(total_stmt)).scalar_one())

        stmt = (
            select(Usuario)
            .where(*conditions)
            .order_by(Usuario.created_at.desc(), Usuario.id.desc())
            .offset(skip)
            .limit(limit)
        )
        result = await self.session.execute(stmt)
        usuarios = list(result.scalars().all())
        roles = await self.roles_para_usuarios([usuario.id for usuario in usuarios])
        return usuarios, roles, total

    async def roles_para_usuarios(self, usuario_ids: Sequence[int]) -> dict[int, list[str]]:
        ids = list(usuario_ids)
        if not ids:
            return {}
        result = await self.session.execute(
            select(UsuarioRol.usuario_id, UsuarioRol.rol_codigo).where(
                UsuarioRol.usuario_id.in_(ids)
            )
        )
        mapping: dict[int, list[str]] = {}
        for usuario_id, rol_codigo in result.all():
            mapping.setdefault(usuario_id, []).append(rol_codigo)
        for roles in mapping.values():
            roles.sort()
        return mapping

    async def roles_de_usuario(self, usuario_id: int) -> list[str]:
        result = await self.session.execute(
            select(UsuarioRol.rol_codigo).where(UsuarioRol.usuario_id == usuario_id)
        )
        return sorted(row[0] for row in result.all())

    async def reemplazar_roles(
        self,
        usuario_id: int,
        deseados: Sequence[str],
        *,
        actor_id: int,
    ) -> None:
        deseados_set = set(deseados)
        result = await self.session.execute(
            select(UsuarioRol).where(UsuarioRol.usuario_id == usuario_id)
        )
        existentes = list(result.scalars().all())
        existentes_codigos = {row.rol_codigo for row in existentes}

        for row in existentes:
            if row.rol_codigo not in deseados_set:
                await self.session.delete(row)

        for codigo in sorted(deseados_set - existentes_codigos):
            self.session.add(
                UsuarioRol(
                    usuario_id=usuario_id,
                    rol_codigo=codigo,
                    asignado_por_id=actor_id,
                )
            )

        await self.session.flush()

    async def get_active_admin_ids_for_update(self) -> list[int]:
        await self.session.execute(
            select(func.pg_advisory_xact_lock(_ADMIN_GUARD_ADVISORY_LOCK_KEY))
        )
        stmt = (
            select(Usuario.id)
            .join(UsuarioRol, UsuarioRol.usuario_id == Usuario.id)
            .where(
                UsuarioRol.rol_codigo == "ADMIN",
                Usuario.activo.is_(True),
                Usuario.deleted_at.is_(None),
            )
            .order_by(Usuario.id)
            .with_for_update()
        )
        result = await self.session.execute(stmt)
        return [row[0] for row in result.all()]
