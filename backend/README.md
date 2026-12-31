# Food Store v2 — Backend API

API REST asíncrona para e-commerce, operación de pedidos, control de stock atómico y pagos con MercadoPago.  
Volver al [README principal](../README.md) · **Swagger local:** `http://localhost:8000/docs` *(deshabilitado en `ENVIRONMENT=production`)*

## Stack

- **Core:** Python 3.12, FastAPI, SQLModel, SQLAlchemy Async, psycopg 3, PostgreSQL 16
- **Migraciones & Validación:** Alembic, Pydantic v2 (`BaseSchema(extra="forbid")`)
- **Seguridad & Integraciones:** PyJWT, bcrypt, Google Identity Services (`google-auth`), MercadoPago SDK (Checkout Pro + Orders API), `slowapi` + Redis, `nh3`
- **Calidad & Testing:** Ruff, pytest, pytest-asyncio, pytest-cov (`concurrency = greenlet,thread`)

## Arquitectura: Modular Monolith + Clean Architecture liviana

```text
app/
├── core/        # Config, engine async, seguridad JWT/bcrypt, rate limit y UnitOfWork
├── db/          # Metadata de Alembic y seed idempotente
├── shared/      # RFC 7807, RBAC dependencies, BaseSchema, money.py, BaseRepository
└── modules/
    ├── auth/          # Login, registro, Google OAuth, cookies HttpOnly
    ├── users/         # Perfil propio (/users/me) y cambio de contraseña
    ├── usuarios/      # Modelo y UsuarioRepository
    ├── refreshtokens/ # Rotación, replay detection, RefreshTokenRepository y purga CLI
    ├── admin/         # Gestión de usuarios, roles y guarda concurrente último ADMIN
    ├── categorias/    # Árbol jerárquico con CTEs anti-ciclo y advisory lock
    ├── ingredientes/  # CRUD, flag de alérgeno y baja protegida (409)
    ├── productos/     # Catálogo público/gestión; services/ (catalog, management, validation, serializers)
    ├── direcciones/   # CRUD con lock por usuario y marca de predeterminada
    ├── pedidos/       # FSM explícita, snapshots; services/ (creation, pre_checkout, state_machine, queries)
    ├── pagos/         # services/ (card_payments, checkout_pro, reconciliation, webhook_events),
    │                  # gateway/ (protocol.py + mercadopago_sdk.py) y webhook.py (HMAC + parsing)
    ├── metricas/      # KPIs, ventas por período, productos top y pedidos por estado
    └── configuracion/ # Lectura pública y actualización auditada (costo_envio, horarios, etc.)
```

### Invariantes y decisiones clave
- **Dueño único de transacciones:** `UnitOfWork` ([`app/core/uow.py`](app/core/uow.py)) es el único lugar autorizado para `commit()`/`rollback()`, verificado automáticamente por [`tests/test_commit_hygiene.py`](tests/test_commit_hygiene.py).
- **Cero bypasses de repositorio:** todos los servicios acceden a PostgreSQL a través de repositorios (`0` llamadas directas a `uow.session` en servicios y `0` dependencias circulares).
- **Puerto/adaptador pragmático:** `modules/pagos/gateway/` separa el contrato (`Protocol`, DTOs y excepciones en `protocol.py`) del adaptador SDK (`mercadopago_sdk.py`), simplificando los tests con `FakeMercadoPagoGateway`.
- **Utilidades compartidas:** `money()` y `serialize_money()` viven en [`app/shared/money.py`](app/shared/money.py) evitando acoplamientos cruzados hacia `pedidos.schemas`.
- **Integridad de dominio y contratos:** respuestas uniformes RFC 7807 (`application/problem+json`), stock atómico SQL (`WHERE (stock_cantidad + delta) >= 0 RETURNING`), bloqueo ordenado `lock_by_ids` y snapshots inmutables en pedidos.

## Setup local

```bash
# Crear bases en PostgreSQL 15+
createdb foodstore
createdb foodstore_test

cp .env.example .env      # completar DATABASE_URL, TEST_DATABASE_URL, SECRET_KEY y ADMIN_*
python -m venv .venv
source .venv/bin/activate # Linux/macOS
.venv\Scripts\activate    # Windows PowerShell

pip install -r requirements-dev.txt
alembic upgrade head
python -m app.db.seed     # idempotente
python -m app.server      # http://localhost:8000
```

> **Windows:** iniciar siempre con `python -m app.server` (usa `SelectorEventLoop`, requerido por psycopg async).

## Verificación y calidad

```bash
ruff check app tests alembic
pytest tests/test_commit_hygiene.py
pytest --cov=app --cov-report=term-missing --cov-fail-under=85
```

### Baseline verificado
- `ruff check app tests alembic`: **`0` errores**
- `alembic downgrade base → upgrade head → check`: **sin drift** (`head: e1f2a3b4c5d6`)
- `pytest --cov=app --cov-fail-under=85`: **956/956 passed · Cobertura real 93.43%** (incluye `test_commit_hygiene.py` y `test_migrations.py`)

Referencia de variables de entorno en [`.env.example`](.env.example) y guía de deploy Docker/Render en [`../docs/DEPLOY.md`](../docs/DEPLOY.md).
