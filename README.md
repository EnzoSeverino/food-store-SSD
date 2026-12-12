# Food Store - Base Repository

E-commerce system for food products developed with **Spec-Driven Development (SDD)** using OPSX and Claude Code.

---

## System documentation

Before writing any code, read the three documents in `docs/`:

| File | Content |
|------|---------|
| `docs/Descripcion.txt` | Product vision, system actors, and technology stack |
| `docs/Integrador.txt` | Layered architecture, ERD, REST API, and design patterns |
| `docs/Historias_de_usuario.txt` | US-000 to US-076 with acceptance criteria and business rules |

These documents are the source of truth for the system. The agent reads them before each proposal.

---

## Technology stack

**Backend**: FastAPI, SQLModel, PostgreSQL, Alembic, bcrypt, python-jose, slowapi, MercadoPago SDK  
**Frontend**: React, TypeScript, Vite, TanStack Query, TanStack Form, Zustand, Axios, Tailwind CSS, Recharts

---

## Development setup

### Prerequisites
- Python 3.11+
- Node.js 18+
- PostgreSQL 15+
- Claude Code: `npm install -g @anthropic-ai/claude-code`
- OpenSpec CLI: `npm install -g @fission-ai/openspec`

### 1. Clone and initialize

```bash
git clone <repo-url> food-store
cd food-store
```

### 2. Initialize OpenSpec

```bash
npx @fission-ai/openspec@latest init
```

This creates the `openspec/` folder where project artifacts live.

### 3. Backend

Create the PostgreSQL databases (once):

```bash
createdb foodstore
createdb foodstore_test
```

Then:

```bash
cd backend
cp .env.example .env
# Edit .env and set DATABASE_URL, SECRET_KEY, TEST_DATABASE_URL, and ADMIN_* values.

python -m venv .venv
source .venv/bin/activate   # Linux/Mac
.venv\Scripts\activate      # Windows

pip install -r requirements.txt
alembic upgrade head
python -m app.db.seed
python -m app.server
```

Notes:
- `python -m app.server` starts uvicorn with `--reload` on a selector event loop. On Windows, uvicorn's `--loop asyncio` resolves to `ProactorEventLoop`, which async psycopg rejects with `InterfaceError`, so a plain `uvicorn app.main:app` fails on every database-backed endpoint there. On other platforms the runner behaves like `uvicorn app.main:app --reload`.
- `python -m app.db.seed` is idempotent: running it again keeps the same counts and does not change an existing admin password.
- `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `ADMIN_NOMBRE` are required for the seed (no default credentials in code).
- `TEST_DATABASE_URL` must point to a separate database used by pytest.

API available at `http://localhost:8000`  
Swagger docs at `http://localhost:8000/docs`

### 4. Frontend

Requires Node.js `^22.12.0 || ^24.0.0 || >=26.0.0` (`.nvmrc` pins `24`).

```bash
cd frontend
cp .env.example .env
# Defaults already point at the local API: VITE_API_BASE_URL=http://localhost:8000/api/v1

npm install
npm run dev
```

App available at `http://localhost:5173`. The dev server fails instead of switching port if 5173 is
taken (`strictPort`).

| Command | Purpose |
|---------|---------|
| `npm run dev` | Start the dev server on `http://localhost:5173` |
| `npm run build` | Type-check and produce the static build in `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run typecheck` | Type-check without emitting files |
| `npm test` | Run the test suite once |
| `npm run test:watch` | Run the test suite in watch mode |

`VITE_API_BASE_URL` is required and must be an absolute `http`/`https` URL that already includes the
`/api/v1` prefix. `VITE_MERCADOPAGO_PUBLIC_KEY` is optional. If the API base URL is missing or
invalid, the app renders a configuration error screen instead of mounting the router.

### Frontend HTTP client

All requests go through the `api` singleton exported from `@/shared/api`. It resolves relative paths
against `VITE_API_BASE_URL`, attaches the access token when there is a session and rejects with an
`ApiError`:

```ts
import { api, isApiError } from '@/shared/api'

const productos = await api.get<Producto[]>('/productos')

try {
  await api.post('/pedidos', payload)
} catch (error) {
  if (isApiError(error)) {
    console.error(error.status, error.type, error.title, error.errors)
  }
}
```

`ApiError` mirrors RFC 7807 with `status`, `type`, `title`, optional `detail` and `instance`, and
`errors: { field, message }[]` (always an array). Network failures use `status: 0` and
`type: 'urn:foodstore:error:network'`; non-conforming bodies keep the HTTP status and use
`type: 'urn:foodstore:error:unexpected'`. A 401 without a registered handler clears the local session
and does not retry; `setUnauthorizedHandler` is the seam that `04 app-shell-role-navigation` uses to add
the refresh flow.

### Frontend routes

The route tree lives in `frontend/src/app/router.tsx`:

| Path | Layout | Page slice | Status |
|------|--------|------------|--------|
| `/` | Public | `pages/home` | Home placeholder |
| `/login` | Public | `pages/login` | Login form, navigates to `/` on success |
| `/register` | Public | `pages/register` | Registration form, signs in and navigates to `/` on success |
| `/perfil` | Private | `pages/perfil` | Placeholder, implemented in `05 user-profile` |
| `*` | Public | `pages/not-found` | 404 page with the public header |

`/perfil` is still a placeholder: the router tree does not change when `05` replaces its content.
Route guards and the authenticated shell arrive in `04 app-shell-role-navigation`.

---

## Development workflow (OPSX)

Every system change follows this cycle:

```
/opsx:explore   ->  think before committing (optional)
/opsx:propose   ->  generate proposal + design + tasks
/opsx:apply     ->  implement task by task
/opsx:archive   ->  sync specs and close the change
```

### Implementation order

```
us-000-setup               -> infrastructure baseline (Sprint 0)
us-001-auth                -> JWT / RBAC / refresh tokens
us-002-categorias          -> hierarchical catalog
us-003-productos           -> CRUD / stock / ingredients
us-004-carrito             -> client-side state with Zustand
us-005-pedidos             -> UoW / FSM / audit trail
us-006-pagos-mercadopago   -> checkout / webhooks IPN
us-007-admin               -> admin panel / metrics
us-008-direcciones         -> delivery addresses
```

---

## Environment variables

Create `backend/.env` from `backend/.env.example`:

```env
DATABASE_URL=postgresql://user:password@localhost:5432/foodstore
SECRET_KEY=replace-with-a-random-secret-key-at-least-64-characters-long-0000000
ACCESS_TOKEN_EXPIRE_MINUTES=30
REFRESH_TOKEN_EXPIRE_DAYS=7
MP_ACCESS_TOKEN=TEST-your-mercadopago-access-token
MP_PUBLIC_KEY=TEST-your-mercadopago-public-key
# CORS_ORIGINS accepts comma-separated values or a JSON array.
CORS_ORIGINS=http://localhost:5173

ADMIN_EMAIL=admin@foodstore.com
ADMIN_PASSWORD=Admin1234!
ADMIN_NOMBRE=Administrador
TEST_DATABASE_URL=postgresql://user:password@localhost:5432/foodstore_test
```

Create `frontend/.env` from `frontend/.env.example`:

```env
VITE_API_BASE_URL=http://localhost:8000/api/v1
VITE_MERCADOPAGO_PUBLIC_KEY=TEST-xxx
```

---

## Commit conventions

```
feat(module): change description
fix(module): bug fix description
refactor(module): refactor description
test(module): test description
docs(module): docs change description
```

---

## Didactic branch - `clase-demo`

The [`clase-demo`](../../tree/clase-demo) branch contains the full class walkthrough step by step, with **9 tags** marking the repository state at each SDD milestone. It is a reference for how the repo should look after each step.

```bash
git fetch --tags
git checkout clase-demo
```

| Tag | Repository state |
|-----|------------------|
| `step-0-clean` | Freshly cloned repo |
| `step-2-skills-installed` | After installing skills (skills live in `~/.agents/skills/`, not in the repo) |
| `step-3-kb-generated` | Knowledge base generated in `knowledge-base/` (10 canonical files + README) |
| `step-4-openspec-init` | OpenSpec initialized: `openspec/`, `.opencode/`, `.claude/` |
| `step-5-roadmap-done` | `CHANGES.md` (root) with dependency tree, gates, critical path, and 10 changes |
| `step-6-agents-configured` | `AGENTS.md` (references `CHANGES.md`) and `openspec/config.yaml` with context and rules |
| `step-7a-proposed` | `us-000-setup` proposed: proposal + design + 4 specs + tasks |
| `step-7b-applied` | `us-000-setup` implemented: FastAPI backend + Vite frontend + tests |
| `step-7c-archived` | `us-000-setup` archived: specs synced, change closed |

To jump to a specific state:

```bash
git checkout step-3-kb-generated     # see the repo with the full KB
git checkout step-7c-archived        # see the repo after the first change
git checkout clase-demo              # return to the final state
```

### Skills used in the class

- **kb-creator** - generates the knowledge base in `knowledge-base/`. Repo: [JuanCruzRobledo/kb-creator](https://github.com/JuanCruzRobledo/kb-creator).
- **roadmap-generator** - generates `CHANGES.md` (root) from the KB. Repo: [JuanCruzRobledo/roadmap-generator](https://github.com/JuanCruzRobledo/roadmap-generator).

Install:

```bash
npx skills add https://github.com/JuanCruzRobledo/kb-creator
npx skills add https://github.com/JuanCruzRobledo/roadmap-generator
```
