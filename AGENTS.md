# AGENTS.md — Reglas de trabajo del repositorio Food Store (v1 → v2)

## Commits manuales
- **Nunca ejecutar `git commit`.** El usuario realiza todos los commits manualmente.
- **Al cerrar cada bloque o sub-bloque**, incluir siempre un **mensaje de commit sugerido** en formato Conventional Commits (por ejemplo: `fix(auth): v2 bloque 1.1 - seguridad de auth, sesiones, RBAC y PyJWT`).

## Fuente de verdad y flujo incremental
- Tomar como fuente de verdad [docs/AUDIT_V1_TO_V2.md](docs/AUDIT_V1_TO_V2.md) y los contratos vigentes en `openspec/specs/`.
- Trabajar siempre en **bloques chicos e independientes**. No hacer cambios masivos en todo el repositorio de una sola vez.
- Antes o junto a cualquier cambio de contrato HTTP/dominio, actualizar la spec correspondiente en `openspec/specs/`.
- Antes de editar código en un bloque nuevo, presentar un plan breve y confirmar decisiones abiertas cuando corresponda.

## Base sólida de v1 a preservar (sección 3 del reporte)
- `UnitOfWork` como único dueño de `commit()`/`rollback()` (`backend/app/core/uow.py`, protegido por `backend/tests/test_commit_hygiene.py`).
- Envelope de error RFC 7807 (`application/problem+json`) y `BaseSchema(extra="forbid")`.
- Updates atómicos de stock en SQL (`WHERE (stock_cantidad + delta) >= 0 RETURNING`) y `lock_by_ids` ordenado por `id`.
- Snapshots inmutables e historial append-only en pedidos (`direccion_snapshot`, `nombre_snapshot`, `precio_snapshot`, `historial_estados_pedido`).
- Compatibilidad de contratos `/api/v1/*` (solo cambios aditivos o coordinados con frontend).

## Entorno y verificación
- SO / Shell: Windows / PowerShell.
- Tests backend: ejecutar contra PostgreSQL real desde `backend/` usando `.\.venv\Scripts\python.exe -m pytest ...`.
- No dar por cerrado un bloque sin tests de regresión reales para los hallazgos corregidos y `tests/test_commit_hygiene.py` en verde.
