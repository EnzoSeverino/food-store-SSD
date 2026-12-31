# Food Store v2 — E-Commerce & Gestión Gastronómica Full-Stack

Plataforma full-stack de e-commerce y operación gastronómica con catálogo filtrable por alérgenos, carrito persistente, checkout multi-método (MercadoPago Checkout Pro, Tarjeta embebida y Efectivo), máquina de estados de pedidos, control de stock atómico y panel de administración con métricas.

Desarrollada de punta a punta con **Spec-Driven Development (SDD / OpenSpec)**, arquitectura en capas en backend y **Feature-Sliced Design (FSD v2.1)** en frontend.

![Python 3.12](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.115+-009688?logo=fastapi&logoColor=white)
![PostgreSQL 16](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?logo=tailwindcss&logoColor=white)
![Backend Coverage](https://img.shields.io/badge/Coverage-93.43%25-success)
![Tests](https://img.shields.io/badge/Tests-1%2C948_passed-success)
![CI](https://img.shields.io/badge/CI-GitHub_Actions-2088FF?logo=githubactions&logoColor=white)

> **Live Demo:** https://food-store-sdd-app.vercel.app  
> **Cuenta demo (`ADMIN`):** `admin@example.com` / `Admin1234!` *(también podés crear una cuenta `CLIENT` propia desde `/register` o con Google)*  
> *Nota: el backend corre en Render (plan gratuito), por lo que el primer request tras inactividad puede demorar ~30–50 s por cold start.*  
> **Docs por capa:** [`frontend/README.md`](frontend/README.md) · [`backend/README.md`](backend/README.md) · [`docs/DEPLOY.md`](docs/DEPLOY.md)

---

## Vista previa

![Catálogo público de Food Store v2](docs/screenshots/03-catalogo.png)

| Dashboard de Métricas (`ADMIN`) | Checkout — Métodos de pago v2 |
|---|---|
| ![Admin métricas](docs/screenshots/10-admin-metricas.png) | ![Checkout métodos de pago](docs/screenshots/06-checkout.png) |

| Pago con MercadoPago Checkout Pro | Catálogo Mobile (`375px`) |
|---|---|
| ![Pago MercadoPago](docs/screenshots/15-pagar.png) | <img src="docs/screenshots/16-mobile-catalogo.png" alt="Catálogo mobile" width="260" /> |

---

## Qué resuelve y roles del sistema

El sistema unifica la experiencia del cliente final con la operación interna del local bajo un modelo RBAC de cuatro roles evaluados en base de datos en cada request:

| Rol | Home | Capacidades principales |
|-----|------|-------------------------|
| **CLIENT** | `/` | Catálogo con búsqueda y filtro de alérgenos, personalización de ingredientes, carrito persistente, direcciones, checkout, pagos online y seguimiento de pedidos propios. |
| **PEDIDOS** | `/gestion/pedidos` | Panel operativo global de pedidos, filtros por estado/fecha/cliente y transiciones validadas por la FSM (`CONFIRMADO → EN_PREP → EN_CAMINO → ENTREGADO / CANCELADO`). |
| **STOCK** | `/gestion/productos` | CRUD de productos, categorías jerárquicas e ingredientes (con bloqueo `409` si están en uso), ajustes atómicos de stock y disponibilidad. |
| **ADMIN** | `/admin/metricas` | Acceso integral + gestión de usuarios y roles (protección contra baja del último `ADMIN` activo), dashboard de métricas y configuración dinámica del sistema (ej. `costo_envio`). |

---

## Decisiones de ingeniería destacadas

### 1. Seguridad y autenticación lista para producción
- **Sesiones `PyJWT` + cookie `HttpOnly`:** `access_token` en memoria en frontend (cero JWTs en `localStorage`) y `refresh_token` opaco en cookie `HttpOnly` (`Path=/api/v1/auth`) con hash SHA-256 en DB, **rotación en cada uso** y **detección de reutilización** (revoca todas las sesiones activas del usuario ante replay).
- **Google Identity Services (OAuth 2.0):** `POST /api/v1/auth/google` valida el ID Token con `google-auth`, soporta cuentas solo-OAuth (`password_hash` nullable + `google_sub` único) y vincula automáticamente cuentas locales por email verificado.
- **Revocación y RBAC estricto:** los roles y `activo` se leen de PostgreSQL en cada request; desactivar una cuenta bloquea inmediatamente tanto sus access tokens vigentes como `/auth/refresh`.
- **Hardening HTTP y rate limiting:** sanitización HTML con `nh3`, headers `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `CSP` y `HSTS` en producción, `/docs` deshabilitado automáticamente en `ENVIRONMENT=production`, y `slowapi` + **Redis** con validación de `TRUSTED_PROXIES` right-to-left (evita bypass por spoofing de `X-Forwarded-For`).

### 2. Integridad transaccional y modelo de dominio
- **`UnitOfWork` como único dueño de transacciones:** servicios y repositorios nunca llaman `commit()`/`rollback()`. Regla protegida automáticamente por `backend/tests/test_commit_hygiene.py`.
- **Stock atómico en SQL:** actualizaciones condicionales `UPDATE ... WHERE (stock_cantidad + delta) >= 0 RETURNING` y bloqueo ordenado `lock_by_ids` para prevenir deadlocks y sobreventa concurrente.
- **Snapshots inmutables e historial append-only:** cada pedido persiste `direccion_snapshot` (JSONB), `nombre_snapshot`, `precio_snapshot` y transiciones en `historial_estados_pedido`.
- **Contratos HTTP estrictos:** errores uniformes **RFC 7807** (`application/problem+json`), `BaseSchema(extra="forbid")` contra mass assignment y validación explícita de máquina de estados (`PENDIENTE`, `CONFIRMADO`, `EN_PREP`, `EN_CAMINO`, `ENTREGADO`, `CANCELADO`).

### 3. Pagos multi-método (PCI SAQ-A)
- **`MERCADOPAGO` (Checkout Pro):** genera preferencia vía `POST /api/v1/pagos/preferencia` con `source_news=webhooks` y `back_urls`, reconciliada por webhook `type="payment"` y endpoint idempotente `POST /api/v1/pagos/{pedido_id}/sincronizar` con lock `FOR UPDATE`.
- **`TARJETA` (CardPayment Brick embebido):** solo tokens generados en navegador cruzan el backend (`Orders API /v1/orders` vía `POST /api/v1/pagos/crear`), rechazando campos crudos de tarjeta con `400`.
- **`EFECTIVO`:** auto-confirmado atómicamente en el mismo `UnitOfWork` al crear el pedido, descontando stock al instante. (`TRANSFERENCIA` permanece deshabilitada preservando historial.)
- **Webhooks verificados:** validación HMAC `x-signature` con `MP_WEBHOOK_SECRET`, consulta obligatoria del estado real en la API de MercadoPago antes de mutar la base y tabla `webhook_events` para idempotencia.

### 4. Frontend moderno y experiencia de usuario
- **React 19 + TypeScript `strict` + Feature-Sliced Design (FSD v2.1):** separación clara entre `app`, `pages`, `widgets`, `features` y `shared` (verificada por tests estructurales).
- **Design System Stitch unificado:** tokens semánticos en Tailwind CSS v4, componente `Select` custom accesible con `@radix-ui/react-select` (portal, WAI-ARIA, teclado), badges diferenciados por estado, layout limpio para `/login` y `/register`, y transiciones respetando `@media (prefers-reduced-motion: reduce)`.
- **Estado y resiliencia:** TanStack Query v5 para server state + Zustand con selectores atómicos y limpieza cross-user (`clearSessionState()` vacía carrito y cachés al cerrar sesión o cambiar de cuenta). Coordinador **single-flight** para renovación automática de sesión ante `401`.
- **Rendimiento y responsive:** code splitting (rutas cliente frecuentes eager sin parpadeo; módulos pesados de pago/admin lazy) y auditoría responsive verificada en `375px`, `768px`, `1280px` y `1440px` (`0` overflows).

---

## Arquitectura

```mermaid
flowchart LR
    U["Usuario (Browser / Mobile)"] --> FE["SPA React 19 + Vite\n(Vercel)"]
    FE -- "HTTPS + Bearer JWT\nCookie HttpOnly /api/v1/auth" --> API["FastAPI API\n(Render / Railway)\nRouter → Service → Repo → UoW"]
    API --> PG[("PostgreSQL 16\nAlembic + Snapshots\nStock atómico SQL")]
    API --> RD[("Redis\nRate Limit multi-worker")]
    API --> MP["MercadoPago\nCheckout Pro & Orders API"]
    MP -- "Webhook HMAC x-signature" --> API
    FE -. "ID Token" .-> G["Google Identity Services"]
    API -. "Verificación google-auth" .-> G
```

### Trade-offs de arquitectura (sin sobre-ingeniería)

- **Backend — Modular Monolith + Clean Architecture liviana:** cada dominio vive en `app/modules/<modulo>` con flujo `Router → Service → Repository → UnitOfWork` (sin queries SQL directas en servicios). Solo los módulos grandes (`pagos`, `pedidos`, `productos`) se dividen en subpaquetes `services/`, y el patrón puerto/adaptador (`Protocol`) se reserva para integraciones externas (`pagos/gateway/`), evitando el boilerplate de entidades espejo o microservicios innecesarios para este alcance.
- **Frontend — FSD v2.1 pragmático + Atomic Thinking:** capas reales `app / pages / widgets / features / shared` sin capa `entities/` vacía ni carpetas rígidas `atoms/molecules/organisms`. Las páginas complejas separan estado y efectos en `model/use-*-controller.ts` y descomponen la vista en subcomponentes presentacionales puros, con límites y `0` ciclos validados por `structure.test.ts`.
- **Spec-Driven Development (OpenSpec):** los contratos HTTP y de dominio en `openspec/specs/` mantienen alineados backend, frontend y tests de regresión.

---

## Stack tecnológico

| Capa | Tecnologías |
|------|-------------|
| **Backend** | Python 3.12, FastAPI, SQLModel, SQLAlchemy Async, psycopg 3, Alembic, Pydantic v2, PyJWT, bcrypt, google-auth, MercadoPago SDK, slowapi, Redis, nh3, Uvicorn |
| **Frontend** | React 19, TypeScript (strict), Vite 8, Tailwind CSS v4, Radix UI Select, TanStack Query v5, TanStack Form, Zustand v5, Axios, Recharts, Lucide, MercadoPago SDK React |
| **Testing & Calidad** | pytest, pytest-asyncio, pytest-cov (`concurrency = greenlet,thread`), Ruff, Vitest, Testing Library, MSW v3, Playwright E2E, Biome |
| **CI/CD & Deploy** | GitHub Actions (`.github/workflows/ci.yml`), Docker (`backend/Dockerfile`), Vercel (`frontend/vercel.json`), Render/Railway + Cron de purga de `refresh_tokens` |

---

## Galería completa (16 pantallas v2)

| Flujo | Ruta | Captura |
|-------|------|---------|
| **Autenticación** | `/login` | [01-login.png](docs/screenshots/01-login.png) — Layout limpio con Google Login |
| | `/register` | [02-register.png](docs/screenshots/02-register.png) — Registro con Google Login |
| **Cliente** | `/` | [03-catalogo.png](docs/screenshots/03-catalogo.png) — Catálogo público, filtros y alérgenos |
| | `/productos/:id` | [04-producto-detalle.png](docs/screenshots/04-producto-detalle.png) — Detalle con ingredientes removibles |
| | `/carrito` | [05-carrito.png](docs/screenshots/05-carrito.png) — Carrito con personalizaciones |
| | `/checkout` | [06-checkout.png](docs/screenshots/06-checkout.png) — Wizard paso a paso (métodos v2) |
| | `/pagar/:pedidoId` | [15-pagar.png](docs/screenshots/15-pagar.png) — MercadoPago Checkout Pro |
| | `/pedidos/:pedidoId` | [07-pedido-detalle.png](docs/screenshots/07-pedido-detalle.png) — Snapshots, pago y timeline |
| | `/pedidos` | [08-mis-pedidos.png](docs/screenshots/08-mis-pedidos.png) — Mis pedidos propios y badges v2 |
| | `/direcciones` | [09-direcciones.png](docs/screenshots/09-direcciones.png) — Direcciones de entrega |
| **Gestión** | `/gestion/pedidos` | [13-gestion-pedidos.png](docs/screenshots/13-gestion-pedidos.png) — Panel operativo de pedidos |
| | `/gestion/stock` | [14-gestion-stock.png](docs/screenshots/14-gestion-stock.png) — Inventario y ajustes atómicos |
| **Administración** | `/admin/metricas` | [10-admin-metricas.png](docs/screenshots/10-admin-metricas.png) — KPIs y gráficos Recharts |
| | `/admin/usuarios` | [11-admin-usuarios.png](docs/screenshots/11-admin-usuarios.png) — Usuarios y orden canónico de roles |
| | `/admin/configuracion` | [12-admin-configuracion.png](docs/screenshots/12-admin-configuracion.png) — Configuración con auditoría |
| **Responsive** | `/` (`375×812`) | [16-mobile-catalogo.png](docs/screenshots/16-mobile-catalogo.png) — Vista mobile sin overflow |

---

## Resumen de API (`/api/v1`)

La documentación interactiva completa está disponible en **`http://localhost:8000/docs`** (deshabilitada en producción) y los contratos formales en [`openspec/specs/`](openspec/specs/).

| Prefijo | Módulo | Descripción |
|---------|--------|-------------|
| `/health`, `/health/ready` | Core | Liveness y readiness real contra PostgreSQL (`503` si falla DB) |
| `/api/v1/auth` | Auth | `register`, `login`, `google`, `refresh` (cookie `HttpOnly`), `logout`, `me` |
| `/api/v1/users` | Perfil | Perfil propio (`GET/PATCH /me`) y cambio de contraseña |
| `/api/v1/direcciones` | Direcciones | CRUD de direcciones de entrega y marca de predeterminada |
| `/api/v1/productos` | Catálogo | Lectura pública con filtros/alérgenos y mutaciones `STOCK`/`ADMIN` (incl. `PATCH /stock`) |
| `/api/v1/categorias` | Categorías | Árbol jerárquico y baja protegida (`409` con hijos o productos activos) |
| `/api/v1/ingredientes` | Ingredientes | CRUD, flag de alérgeno y baja protegida (`409` si está en uso) |
| `/api/v1/pedidos` | Pedidos | Validación pre-checkout, creación atómica, `solo_propios=true`, detalle y FSM |
| `/api/v1/pagos` | Pagos | `POST /preferencia` (Checkout Pro), `POST /crear` (Tarjeta), `POST /{id}/sincronizar`, `POST /webhook` |
| `/api/v1/admin/usuarios` | Admin | Listado filtrable, edición de roles (con revocación de tokens) y activación/desactivación |
| `/api/v1/admin/metricas` | Métricas | Resumen KPIs, evolución de ventas (`dia`/`semana`/`mes`), top productos y pedidos por estado |
| `/api/v1/admin/configuracion` | Config | Lectura pública y actualización auditada de parámetros (`costo_envio`, horarios, etc.) |

---

## Setup local rápido

### Prerrequisitos
- **Python** `3.11+`
- **Node.js** `24` (ver `frontend/.nvmrc`, engines `^22.12.0 || ^24.0.0 || >=26.0.0`)
- **PostgreSQL** `15+`

### 1. Backend

```bash
createdb foodstore
createdb foodstore_test   # base aislada para pytest y Playwright E2E

cd backend
cp .env.example .env      # completar DATABASE_URL, TEST_DATABASE_URL, SECRET_KEY y ADMIN_*

python -m venv .venv
source .venv/bin/activate # Linux/macOS
.venv\Scripts\activate    # Windows PowerShell

pip install -r requirements-dev.txt
alembic upgrade head
python -m app.db.seed     # idempotente
python -m app.server      # http://localhost:8000 (Swagger en /docs)
```

> **Nota Windows:** iniciar siempre con `python -m app.server` (usa `SelectorEventLoop`, requerido por psycopg async).

### 2. Frontend

```bash
cd frontend
cp .env.example .env
npm install
npm run dev               # http://localhost:5173
```

### Variables de entorno clave

Referencia completa en [`backend/.env.example`](backend/.env.example) y [`frontend/.env.example`](frontend/.env.example):

| Archivo | Variable | Propósito |
|---------|----------|-----------|
| `backend/.env` | `DATABASE_URL` / `TEST_DATABASE_URL` | PostgreSQL principal y base aislada de tests |
| `backend/.env` | `SECRET_KEY` | Firma JWT (`≥ 64` caracteres aleatorios) |
| `backend/.env` | `ENVIRONMENT` / `ENABLE_DOCS` | `production` desactiva `/docs`, fuerza `COOKIE_SECURE` y activa HSTS |
| `backend/.env` | `COOKIE_SECURE` / `COOKIE_SAMESITE` | Política de la cookie `HttpOnly` de `refresh_token` |
| `backend/.env` | `CORS_ORIGINS` / `FRONTEND_URL` | Orígenes permitidos (sin `*`) y URL base de `back_urls` Checkout Pro |
| `backend/.env` | `RATE_LIMIT_STORAGE_URI` / `TRUSTED_PROXIES` | `redis://...` en multi-worker y CIDRs de proxies confiables |
| `backend/.env` | `MP_ACCESS_TOKEN` / `MP_PUBLIC_KEY` / `MP_WEBHOOK_SECRET` / `MP_NOTIFICATION_URL` | Credenciales MercadoPago y validación HMAC del webhook |
| `backend/.env` | `GOOGLE_CLIENT_ID` | OAuth Client ID (vacío deshabilita Google Login) |
| `backend/.env` | `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_NOMBRE` | Credenciales iniciales usadas por `python -m app.db.seed` |
| `frontend/.env` | `VITE_API_BASE_URL` | URL absoluta incluyendo `/api/v1` |
| `frontend/.env` | `VITE_MERCADOPAGO_PUBLIC_KEY` | Public key para CardPayment Brick |
| `frontend/.env` | `VITE_MERCADOPAGO_SANDBOX` | Opcional (`true` para cuentas de prueba `APP_USR-...` en sandbox) |
| `frontend/.env` | `VITE_GOOGLE_CLIENT_ID` | OAuth Client ID para el botón de Google (vacío oculta el botón) |

---

## Calidad, Testing y CI/CD

El workflow [`.github/workflows/ci.yml`](.github/workflows/ci.yml) ejecuta en cada `push`/`PR` a `main` tres jobs con `concurrency` (`cancel-in-progress: true`): `backend` (PostgreSQL 16 + Ruff + Alembic roundtrip/check + pytest `≥ 85%`), `frontend` (typecheck + Biome + Vitest + build) y `e2e` (Playwright `01`–`05` en Chromium con reporte/traces subidos solo si falla).

### Baseline verificado (v2)

| Suite | Comando | Resultado |
|-------|---------|-----------|
| **Alembic** | `alembic downgrade base → upgrade head → check` (`TEST_DATABASE_URL`) | Head `e1f2a3b4c5d6`, sin drift |
| **Backend Lint** | `ruff check app tests alembic` | `0` errores |
| **Backend Tests** | `pytest --cov=app --cov-report=term-missing --cov-fail-under=85` | **956/956 passed** · Cobertura real **93.43%** (incl. `test_commit_hygiene.py` y `test_migrations.py`) |
| **Frontend Checks** | `npm run typecheck`, `typecheck:e2e`, `lint`, `format:check`, `build` | `0` errores, **`0` warnings** de Biome, `0` diffs de formato (LF normalizado en `.gitattributes`) |
| **Frontend Tests** | `npx vitest run` | **142/142 archivos · 987/987 tests passed** (incl. `structure.test.ts`) |
| **E2E Playwright** | `npx playwright test` (`01`–`05`) | **5/5 passed** (`33.0s`) |

> **Primera vez con Playwright:** ejecutar `npx playwright install chromium` en `frontend/`. El runner levanta automáticamente backend y frontend aislados contra `TEST_DATABASE_URL` en los puertos `18000` / `15173`.

---

## Deploy a producción

La arquitectura recomendada es **Vercel** (frontend SPA con [`frontend/vercel.json`](frontend/vercel.json)) + **Render o Railway** (backend Docker con [`backend/Dockerfile`](backend/Dockerfile), PostgreSQL 16, Redis y cron diario de `python -m app.modules.refreshtokens.purge --retention-days 30`).

Consultá la guía completa paso a paso en [**`docs/DEPLOY.md`**](docs/DEPLOY.md) (incluye checklist de variables, estrategia para cookies `HttpOnly` cross-site entre Vercel y Render/Railway y smoke tests post-deploy).

---

## Metodología SDD y estructura del repositorio

El proyecto evolucionó con **Spec-Driven Development (OpenSpec)**: cada capacidad tiene su contrato en `openspec/specs/`, sus cambios archivados en `openspec/changes/archive/` y el cierre v2 documentado en [`docs/AUDIT_V1_TO_V2.md`](docs/AUDIT_V1_TO_V2.md) y [`docs/V2_PRE_RELEASE_BACKLOG.md`](docs/V2_PRE_RELEASE_BACKLOG.md).

```text
food-store-SDD/
├── .gitattributes                # Normalización de finales de línea LF
├── .github/workflows/ci.yml      # Pipeline CI: backend, frontend y E2E
├── backend/
│   ├── README.md                 # Arquitectura modular, UoW y comandos backend
│   ├── alembic/                  # Migraciones (head: e1f2a3b4c5d6)
│   ├── app/
│   │   ├── core/                 # Config, DB async, seguridad, rate limit, UoW
│   │   ├── db/                   # Base metadata y seed idempotente
│   │   ├── modules/              # auth, users, usuarios, admin, metricas, configuracion,
│   │   │                         # productos (services/), categorias, ingredientes,
│   │   │                         # direcciones, pedidos (services/), pagos (services/ + gateway/),
│   │   │                         # refreshtokens
│   │   └── shared/               # RFC 7807, RBAC, BaseSchema, money, repo base
│   ├── tests/                    # Suite integración real contra PostgreSQL
│   ├── Dockerfile                # Imagen productiva python:3.12-slim (non-root)
│   └── .coveragerc               # concurrency = greenlet,thread
├── frontend/
│   ├── README.md                 # FSD v2.1 pragmático, guardas y scripts frontend
│   ├── src/                      # Feature-Sliced Design (app, pages, widgets, features, shared)
│   ├── e2e/                      # 5 flujos Playwright E2E
│   └── vercel.json               # Rewrite API + SPA + headers de seguridad
├── docs/
│   ├── DEPLOY.md                 # Guía operativa de deploy
│   ├── AUDIT_V1_TO_V2.md         # Auditoría técnica v1 → v2
│   ├── V2_PRE_RELEASE_BACKLOG.md # Backlog v2 cerrado
│   └── screenshots/              # 16 capturas v2 de portafolio
└── openspec/                     # Specs vigentes y changes archivados
```

> *Nota sobre `docs/`:* además de las guías operativas, la auditoría y las capturas v2, conserva los documentos de origen del proyecto (`Descripcion.txt`, `Historias_de_usuario.txt`, `Integrador.txt`).

---

## Convenciones

- Commits siguiendo [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`).
- `AGENTS.md` define las reglas de trabajo e invariantes del repositorio.
