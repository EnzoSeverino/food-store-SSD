# Food Store - Base Repository

E-commerce system for food products developed with **Spec-Driven Development (SDD)** using OPSX and Claude Code.

---

## Technology stack

**Backend**: FastAPI, SQLModel, PostgreSQL, Alembic, bcrypt, python-jose, slowapi, MercadoPago SDK  
**Frontend**: React, TypeScript, Vite, TanStack Query, TanStack Form, Zustand, Axios, Tailwind CSS, Recharts

---

## Development setup

### Prerequisites

- Python 3.11+
- Node.js 22.12+ (`frontend/package.json` engines: `^22.12.0 || ^24.0.0 || >=26.0.0`; `.nvmrc` pins `24`)
- PostgreSQL 15+

> OpenSpec CLI and agent tooling are only needed to keep developing the project through OpenSpec
> changes; running the application is not. See
> [Development workflow (SDD)](#development-workflow-sdd) at the end of this file.

### 1. Clone

```bash
git clone <repo-url> food-store
cd food-store
```

### 2. Backend

Create the PostgreSQL database (once):

```bash
createdb foodstore
# Only needed for the test suite (see "Testing"): createdb foodstore_test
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

#### Own-profile endpoints

All three routes are mounted under `/api/v1` by `app/modules/users/router.py` and require a valid
Bearer access token; a missing, expired or invalid token returns `401` in the RFC 7807 problem
format. Ownership is implicit in the token subject, so there is no user id in any path.

| Method | Path | Request body | Success | Validation and conflicts |
|--------|------|--------------|---------|--------------------------|
| `GET` | `/api/v1/users/me` | — | `200` with `id`, `nombre`, `apellido`, `email`, `roles`, `created_at` | — |
| `PATCH` | `/api/v1/users/me` | `{ "nombre", "apellido", "email" }` | `200` with the updated profile | `400` for missing, invalid or unknown fields; `409` when the email belongs to another user |
| `POST` | `/api/v1/users/me/password` | `{ "current_password", "new_password" }` | `204` with no body | `400` with a `body.current_password` field error when the current password is wrong, or `body.new_password` when the new one breaks the password policy |

`nombre` and `apellido` are required strings of 2-80 characters. `email` is required, normalized to
lowercase and must stay unique. Request schemas set `extra="forbid"`, so a `role` (or any other
unknown field) is rejected with `400` and roles are never changed by these endpoints. Responses
never include `password_hash` or any password value.

The password change verifies the current password with bcrypt, stores the new one only as a bcrypt
hash (8-72 UTF-8 bytes), and does not issue new tokens or revoke existing refresh tokens. Access
tokens therefore keep working until they expire. `GET /api/v1/users/me` returns the same profile
shape as the existing `GET /api/v1/auth/me`; both endpoints are kept for clear module ownership.

#### Admin users endpoints

All routes are mounted under `/api/v1` by `app/modules/admin/router.py` and require a valid Bearer
access token with the `ADMIN` role resolved from current database assignments (`401` without a valid
token, `403` for `CLIENT`, `STOCK` or `PEDIDOS`, with no changes). Unknown body fields are rejected
with `400` (`application/problem+json` with `errors`).

| Method | Path | Request | Success | Errors |
|--------|------|---------|---------|--------|
| `GET` | `/api/v1/admin/usuarios` | Query: `skip` (`>=0`, default `0`), `limit` (`1..100`, default `20`), `busqueda` (max 100 chars, case-insensitive match on `nombre`, `apellido` or `email`), `rol` (`ADMIN`/`STOCK`/`PEDIDOS`/`CLIENT`) | `200` with `{ items, total, skip, limit }` ordered newest first (`created_at`, `id` descending); each item has `id`, `nombre`, `apellido`, `email`, `roles`, `activo`, `created_at` | `400` with `query.*` field errors for invalid `rol`, `limit` or `skip`; `401`/`403` |
| `PUT` | `/api/v1/admin/usuarios/{id}` | `{ nombre, apellido, email, roles }` (`nombre`/`apellido` sanitized strings of 2-80 chars, `email` normalized to lowercase, `roles` 1-4 unique values from the four roles) | `200` with the updated user | `400` for invalid/empty roles, unknown roles or unknown fields such as `activo`/`password_hash`; `404` for missing or soft-deleted user; `409` for duplicate email (including soft-deleted users) or when the edit would remove `ADMIN` from the last active administrator |
| `PATCH` | `/api/v1/admin/usuarios/{id}/estado` | `{ activo }` (strict boolean; strings/numbers rejected) | `200` with the updated user | `400` for missing/non-boolean `activo` or unknown fields; `404` for missing or soft-deleted user; `409` when deactivating the last active administrator |

Rules:

- Listings include active and deactivated users and exclude soft-deleted ones. The `rol` filter
  matches users holding that role without duplicating rows.
- Editing replaces `nombre`, `apellido`, `email` and `roles` atomically. Role assignments are
  diffed: existing unchanged rows are preserved (keeping their original `asignado_por_id`), new
  assignments record the acting administrator in `asignado_por_id`, and no duplicate rows are created.
- Every successful `PUT` revokes all active refresh tokens of the edited user in the same
  transaction, so the next refresh returns `401` and the next login issues tokens with the updated
  roles. Authorization reads roles from the database on every request.
- Deactivation (`{"activo": false}`) revokes all active refresh tokens and blocks future logins;
  reactivation (`{"activo": true}`) re-enables login without restoring revoked tokens. Deactivation
  never deletes the user or alters historical orders.
- An active administrator is a non-soft-deleted user with `activo = true` and the `ADMIN` role. Any
  edit that removes `ADMIN` or deactivation that would leave no active administrator returns `409`
  with detail `At least one active ADMIN must remain.` and leaves roles, state and tokens unchanged;
  active-admin rows are locked during the check to serialize concurrent changes.
- Deactivated accounts attempting `POST /api/v1/auth/login` with the correct password receive `403`
  with detail `Cuenta desactivada` and no tokens; a wrong password still returns the shared `401`
  invalid-credentials error.

#### Admin metrics endpoints

All routes are mounted under `/api/v1` by `app/modules/metricas/router.py` and require a valid
Bearer access token with the `ADMIN` role resolved from current database assignments (`401` without
a valid token, `403` for `CLIENT`, `STOCK` or `PEDIDOS`, with no metric data returned). Endpoints are
read-only and accept optional `desde` and `hasta` ISO dates (`YYYY-MM-DD`). The range is inclusive in
UTC: orders (and users) with `created_at` from the start of `desde` through the end of `hasta` are
counted, an omitted bound is unbounded, and `desde > hasta` returns `400` with a `hasta` field error
(`Start date must be on or before end date.`). Malformed dates, unknown `granularidad` values and
invalid `top` values return `400` (`application/problem+json` with `errors` entries such as
`query.desde`, `query.granularidad` or `query.top`). Every sales aggregate counts only orders whose
state is not `CANCELADO`; orders in `PENDIENTE`, `CONFIRMADO`, `EN_PREP`, `EN_CAMINO` and `ENTREGADO`
all count as sales.

| Method | Path | Request | Success | Errors |
|--------|------|---------|---------|--------|
| `GET` | `/api/v1/admin/metricas/resumen` | Query: `desde`, `hasta` | `200` with `{ desde, hasta, total_ventas, cantidad_pedidos, usuarios_registrados, pedidos_por_estado, productos_top }`; `total_ventas` sums counted `pedidos.total` (two decimals), `usuarios_registrados` counts non-deleted users registered in the range regardless of `activo`, `pedidos_por_estado` lists the five non-cancelled states in state order and `productos_top` returns up to five ranked products | `400` with `hasta` or `query.*` field errors; `401`/`403` |
| `GET` | `/api/v1/admin/metricas/ventas` | Query: `granularidad` (`dia` default, `semana` or `mes`), `desde`, `hasta` | `200` with `{ granularidad, desde, hasta, puntos }`; each point has `periodo` (`YYYY-MM-DD` UTC bucket start), `monto_total` (two decimals) and `cantidad_pedidos`; buckets use UTC `DATE_TRUNC` (weeks start Monday, months on day 1), are ordered ascending and periods without counted orders are omitted | `400` for invalid `granularidad` or dates; `401`/`403` |
| `GET` | `/api/v1/admin/metricas/productos-top` | Query: `top` (integer `1..100`, default `10`), `desde`, `hasta` | `200` with `{ top, desde, hasta, items }`; each item has `producto_id`, current `nombre`, `cantidad_vendida` and `ingreso_total` (two decimals, sum of `precio_snapshot * cantidad`), ranked by quantity descending, revenue descending and `producto_id` ascending | `400` for invalid `top` or dates; `401`/`403` |
| `GET` | `/api/v1/admin/metricas/pedidos-por-estado` | Query: `desde`, `hasta` | `200` with `{ desde, hasta, total, items }`; `items` contains one `{ estado_codigo, cantidad }` entry per non-cancelled state in state order, including zero counts, and `total` equals the sum of counts | `400` for dates; `401`/`403` |

#### Admin configuration endpoints

All routes are mounted under `/api/v1` by `app/modules/configuracion/router.py` and require a valid
Bearer access token with the `ADMIN` role resolved from current database assignments (`401` without a
valid token, `403` for `CLIENT`, `STOCK` or `PEDIDOS`, with no configuration data returned and no
change applied). Values live in the key-value `configuracion` table (`clave`, `valor`,
`actualizado_por_id`, `actualizado_en`); rows exist only for keys an administrator has actually
changed, so missing rows resolve to the catalog defaults below.

| Method | Path | Request | Success | Errors |
|--------|------|---------|---------|--------|
| `GET` | `/api/v1/admin/configuracion` | — | `200` with `{ items }` ordered by `clave`; each item has `clave`, `valor`, `tipo` (`decimal` or `texto`), `actualizado_por_id`, `actualizado_por` (actor display name or email, or `null`) and `actualizado_en` (or `null` when never updated) | `401`/`403` |
| `PUT` | `/api/v1/admin/configuracion` | `{ "items": [{ "clave", "valor" }] }` (non-empty list of unique recognized keys, string values) | `200` with the full configuration list in the same shape as `GET`, reflecting the new values and audit metadata | `400` with `items.<index>.clave` or `items.<index>.valor` field errors for unknown/duplicate keys or invalid values, and schema errors for an empty `items` list or unknown fields; `401`/`403` |

Key catalog, types and defaults:

| `clave` | `tipo` | Default | Validation and normalization |
|---------|--------|---------|------------------------------|
| `costo_envio` | `decimal` | `50.00` | Decimal between `0` and `99999999.99` with at most two decimals (`^\d+(\.\d{1,2})?$` after trimming); negatives, more than two decimals, non-numeric text and overflow return `400`; normalized to two decimals, so `"60"` is stored and returned as `"60.00"` |
| `horario_atencion` | `texto` | `Lunes a domingo de 09:00 a 23:00` | Trimmed; empty/whitespace-only values and values over 200 characters return `400` |
| `mensaje_sistema` | `texto` | `Bienvenido a Food Store` | Same text rule as above |
| `zona_entrega` | `texto` | `Ciudad Autónoma de Buenos Aires` | Same text rule as above |

Rules:

- `PUT` validates the whole list before writing and collects every error into a single `400`
  (`application/problem+json`): unknown keys report `items.<index>.clave` (`Unknown configuration
  key "<clave>".`), repeated keys report `items.<index>.clave` (`Duplicate configuration key
  "<clave>".`), and invalid values report `items.<index>.valor` with the catalog message. Unknown
  request fields and malformed payloads fail at the schema layer with `400` (for example
  `body.items`, `body.extra` or `body.items.0.otro`). An invalid batch persists nothing.
- Only keys whose normalized value actually changed are written, in one transaction. Each written
  key records `actualizado_por_id` (the acting administrator) and `actualizado_en`; keys sent with
  their current value keep their previous actor and timestamp. Sending a catalog default for a key
  with no stored row writes nothing.
- A stored value that fails catalog validation is treated as unreadable: reads return the catalog
  default for that key while keeping the row's audit metadata.
- Configuration is read from the database on every request with no restart or cache invalidation.
  Order creation and pre-checkout validation use the current `costo_envio` value (falling back to
  `50.00` when the row is missing or unreadable) and compute `total = subtotal + costo_envio`; the
  order stores that `costo_envio`, and existing orders keep their stored cost and total after later
  configuration changes.

#### Product catalog and stock endpoints

All routes are mounted under `/api/v1` by `app/modules/productos/router.py`. Public reads accept a
missing, expired or invalid bearer token and treat it as anonymous; mutations require a valid bearer
token with role `STOCK` or `ADMIN` (`401` without valid authentication, `403` for other roles).
Request and response bodies are JSON; validation and domain errors use the RFC 7807 problem envelope
(`application/problem+json`) and unknown request fields are rejected with `400`.

| Method | Path | Access | Request | Success |
|--------|------|--------|---------|---------|
| `GET` | `/api/v1/productos` | Public | Query: `skip` (`>=0`, default `0`), `limit` (`1..100`, default `20`), `categoria`, `busqueda` (max 100 chars), `precio_min`, `precio_max` (non-negative, at most two decimals), `disponible`, `incluir_eliminados`, `excluir_alergenos` (comma-separated positive ingredient ids) | `200` with `{ items, total, skip, limit }` ordered by `nombre`, `id`; public items include `hay_stock` and never `stock_cantidad` |
| `GET` | `/api/v1/productos/{producto_id}` | Public | Query: `incluir_eliminados` (management only) | `200` with product detail; public detail includes `hay_stock`, `categorias` and `ingredientes` (allergen flag) and never `stock_cantidad`; management detail includes `stock_cantidad` and `deleted_at` |
| `POST` | `/api/v1/productos` | `STOCK`/`ADMIN` | `{ nombre, descripcion, imagen_url, precio_base, stock_cantidad?, disponible?, categorias?, ingredientes? }` | `201` with the management product detail |
| `PUT` | `/api/v1/productos/{producto_id}` | `STOCK`/`ADMIN` | Same scalar fields plus optional `disponible`, `categorias`, `ingredientes`; `stock_cantidad` is rejected as an unknown field | `200` with the updated management product detail; `404` for missing or soft-deleted product |
| `DELETE` | `/api/v1/productos/{producto_id}` | `STOCK`/`ADMIN` | — | `204` with no body; soft-deletes the product; `404` when missing or already deleted |
| `PUT` | `/api/v1/productos/{producto_id}/categorias` | `STOCK`/`ADMIN` | `{ "categorias": [{ "categoria_id", "es_principal" }] }` (defaults to empty list) | `200` with the management product detail after atomic replacement |
| `PUT` | `/api/v1/productos/{producto_id}/ingredientes` | `STOCK`/`ADMIN` | `{ "ingredientes": [{ "ingrediente_id", "es_removible" }] }` (defaults to empty list) | `200` with the management product detail after atomic replacement |
| `PATCH` | `/api/v1/productos/{producto_id}/disponibilidad` | `STOCK`/`ADMIN` | `{ "disponible": boolean }` | `200` with the updated management product detail |
| `PATCH` | `/api/v1/productos/{producto_id}/stock` | `STOCK`/`ADMIN` | `{ "cantidad": integer, "operacion"?: "incremento" \| "absoluto" }` (default `incremento`) | `200` with the management product detail including the new `stock_cantidad` |

Public listing rules: anonymous and non-management callers only see products with `disponible = true`
and `deleted_at IS NULL`, and `disponible=false` / `incluir_eliminados=true` cannot broaden that
visibility. `categoria` matches the category and all its active descendants; an unknown or
soft-deleted category returns `404`. `busqueda` is a case-insensitive literal substring match
(`%`, `_` and `\` are escaped). `precio_min` greater than `precio_max` returns `400`. Malformed
`excluir_alergenos` values return `400`. `STOCK`/`ADMIN` callers get management fields
(`stock_cantidad`, `deleted_at`) and may include unavailable products via `disponible` and
soft-deleted products via `incluir_eliminados=true`.

Product write rules: `nombre` (max 150), `descripcion` (max 2000) and `imagen_url` (max 500) are
required sanitized strings; `precio_base` must be greater than zero with at most two decimals;
`stock_cantidad` defaults to `0` and must be a non-negative integer on creation; `disponible`
defaults to `true`. `PUT` never changes `stock_cantidad` (stock changes only through the stock
endpoint) and replaces `categorias`/`ingredientes` only when those fields are present. Category
replacement rejects duplicate ids, unknown or soft-deleted categories, and more than one
`es_principal` (`400`); a non-empty list with no principal marks the first entry as principal.
Ingredient replacement rejects duplicate ids and new references to unknown or soft-deleted
ingredients (`400`); a soft-deleted ingredient already associated with that product may be kept.
Both replacement endpoints leave existing associations unchanged when validation fails.

Stock rules: `incremento` adds the signed `cantidad` atomically; `absoluto` sets the stock and
rejects negative quantities at schema level (`400`); a non-integer `cantidad` or unknown operation
is `400`. An `incremento` whose result would be negative returns `409` and leaves stock unchanged
(the conditional `UPDATE ... RETURNING` also prevents concurrent overdraw). Availability and stock
operations return `404` for missing or soft-deleted products.

#### Payments (MercadoPago) endpoints

Payments are mounted under `/api/v1/pagos` by `app/modules/pagos/router.py`. The backend uses the
MercadoPago Checkout API (Orders API) through the `mercadopago` Python SDK and the frontend renders
the `@mercadopago/sdk-react` CardPayment brick. Only browser-generated card tokens cross our API:
raw card data (`card_number`, `cvv`, `expiration`, etc.) and client-supplied `idempotency_key` are
rejected as unknown fields with `400`.

| Method | Path | Access | Request | Success |
|--------|------|--------|---------|---------|
| `POST` | `/api/v1/pagos/crear` | `CLIENT`/`ADMIN` owner of the order | `{ pedido_id, card_token, payment_method_id, installments?, issuer_id? }` | `201` with the payment attempt (`id`, `pedido_id`, `mp_payment_id`, `mp_status`, `mp_status_detail`, `external_reference`, `monto`, `created_at`, `updated_at`) |
| `POST` | `/api/v1/pagos/webhook` | Public (MercadoPago signature) | Headers `x-signature`, `x-request-id`; query `data.id`; optional JSON `{ type, data: { id } }` | `200 { "status": "ok" }` immediately, processing runs asynchronously |
| `GET` | `/api/v1/pagos/{pedido_id}` | Owner `CLIENT`, `PEDIDOS`, `ADMIN` | - | `200` with the latest payment attempt |

`POST /api/v1/pagos/crear` requires a `PENDIENTE` order whose payment method is `MERCADOPAGO`:
`409` for non-pending orders or an already active attempt, `400` for other payment methods, `403`
for other owners, `404` for unknown orders, `502` when MercadoPago fails (the attempt is recorded as
`rejected` with `gateway_error`) and `503` when `MP_ACCESS_TOKEN` is not configured. Each attempt
gets a server-generated UUID `idempotency_key` sent to MercadoPago as `x-idempotency-key`; at most
one `pending`/`in_process` attempt may exist per order. An `approved` result confirms the order
through the `SISTEMA` FSM path (`PENDIENTE -> CONFIRMADO`, stock decrement and history row);
`pending`, `in_process`, `rejected` and `cancelled` leave it `PENDIENTE`. Retrying after
`rejected`/`cancelled` creates a new attempt and preserves the previous attempt.

The webhook validates the MercadoPago signature with `MP_WEBHOOK_SECRET` (invalid/missing signature
returns `401`, an empty secret returns `503`) and never trusts the notification payload: it queries
the real order through MercadoPago before updating the matching attempt. Duplicate or concurrent
notifications confirm the order (and decrement stock) once, unknown resources are acknowledged
without changes, and an approved payment targeting a non-pending/cancelled order records `approved`
without changing the order.

`GET /api/v1/pedidos/{id}` includes a `pago` field with the latest payment attempt summary or `null`
when the order has no attempts; the existing detail fields and authorization rules are unchanged.

Sandbox card flow: configure the MercadoPago Sandbox credentials, open a `PENDIENTE` `MERCADOPAGO`
order at `/pagar/:pedidoId`, complete the CardPayment brick with a MercadoPago test card (the brick
tokenizes the card in the browser) and submit. The app navigates to `/pagar/:pedidoId/resultado`,
which reads the canonical payment status and polls every 3 seconds while `pending`/`in_process`:
`approved` shows success with the updated order state, `rejected` shows `mp_status_detail` with a
retry link, and `cancelled` offers retry. Retrying returns to `/pagar/:pedidoId` without creating a
new attempt until the client submits the form again.

### 3. Frontend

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
`/api/v1` prefix. `VITE_MERCADOPAGO_PUBLIC_KEY` is optional for the rest of the app but is required
to render the card payment brick; when it is missing or whitespace, `/pagar/:pedidoId` shows an
explicit configuration message instead of the brick. If the API base URL is missing or invalid, the
app renders a configuration error screen instead of mounting the router.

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
`type: 'urn:foodstore:error:unexpected'`.

**Automatic session renewal.** `app/bootstrap.tsx` installs a single-flight refresh coordinator
(`app/session.ts` + `shared/api/session-refresh.ts`) before mounting the router. On a `401`:

1. The request is rejected without renewal when the config sets `skipAuthRefresh: true`. `login`,
   `register`, `logout` and `refresh` opt out so bad credentials never trigger a renewal or a logout.
2. Otherwise the coordinator calls `POST /auth/refresh` once, and every concurrent `401` waits for that
   same renewal. A successful renewal updates the tokens only if the refresh token that started it is
   still the current one (so logout or an account switch during the renewal wins) and retries each
   request once with the new access token.
3. A failed renewal, or a `401` without a refresh token, clears the local session and redirects to
   `/login` once per burst via `window.location.assign('/login')`, which also drops the in-memory state
   and the Query cache.

A request that fails again after the single retry rejects without a third attempt. The redirect lives
outside the React tree because the handler cannot use `useNavigate`; `RequireAuth` still covers the
in-app case where the session is cleared while a guarded route is mounted.

**Error messages and non-blocking toasts.** `shared/api/error-messages.ts` maps final errors to the
messages required by the `http-client` spec, and `shared/api/error-toast.ts` decides which ones become
a toast. The notifier is installed next to the session handler, so it also covers requests made outside
TanStack Query.

| Status | Message |
|--------|---------|
| `400` with `errors` | Each field keeps its own original message; no generic message replaces them |
| `403` | No tenés permisos para esta acción |
| `404` | Recurso no encontrado |
| `429` | Demasiadas solicitudes, esperá un momento |
| `5xx` | Error interno, intentá de nuevo más tarde |
| Network (`status: 0`) | No pudimos conectar con el servidor. Revisá tu conexión |

`403`, `404`, `429`, `5xx` and network failures produce a single non-blocking error toast that does not
move focus and is skipped while an identical message is already visible. `400` stays with the form (its
field errors are rendered next to the inputs) and `401` stays with the session flow, so neither creates
a global toast; a `401` that the renewal recovered creates no toast at all.

### Frontend routes

Every route renders inside a single `AppShellLayout` (`frontend/src/app/layouts/app-shell-layout.tsx`).
The shell shows the anonymous menu (Catálogo, Iniciar sesión, Crear cuenta) without a session and
the role menu from `frontend/src/shared/config/navigation.ts` with one. Public/private is a property
of the route, enforced by `RequireAuth` and `RequireRole` (`frontend/src/app/guards/`). The route
tree lives in `frontend/src/app/router.tsx`:

| Path | Access | Page | Description |
|------|--------|------------|--------|
| `/` | Public | `pages/home` | Public catalog with search, category/price/allergen filters, skeletons, pagination |
| `/productos/:id` | Public | `pages/producto-detalle` | Public product detail with categories, ingredients, allergen badges, and availability |
| `/login` | Public | `pages/login` | Login form with distinct deactivated-account message on `403`, redirects to the saved destination or the role home |
| `/register` | Public | `pages/register` | Registration form, same post-session redirect |
| `/checkout` | `CLIENT`, `ADMIN` | `pages/checkout` | Step checkout (address → payment method → summary) with pre-checkout validation, price-drift resolution, order confirmation and cart clearing |
| `/perfil` | Authenticated | `pages/perfil` | Profile page: view/edit profile data and change password |
| `/carrito` | `CLIENT`, `ADMIN` | `pages/carrito` | Cart page: quantities, excluded-ingredient customization, subtotals and empty state (plus the app-wide cart drawer) |
| `/pedidos` | `CLIENT`, `ADMIN` | `pages/pedidos` | My orders: list with state/date filters and pagination |
| `/pedidos/:pedidoId` | `CLIENT`, `ADMIN` | `pages/pedidos` | Order detail: line snapshots with exclusions, address snapshot, payment attempt and state timeline |
| `/pagar/:pedidoId` | `CLIENT`, `ADMIN` | `pages/pagar` | MercadoPago card payment page with the `@mercadopago/sdk-react` CardPayment brick |
| `/pagar/:pedidoId/resultado` | `CLIENT`, `ADMIN` | `pages/pagar` | Payment result page with canonical status polling and retry navigation |
| `/direcciones` | Authenticated | `pages/direcciones` | Delivery addresses: list, create/edit form and default selection |
| `/gestion/productos` | `STOCK`, `ADMIN` | `pages/gestion-productos` | Product management: list/search, create/edit/delete, category and ingredient associations |
| `/gestion/categorias` | `STOCK`, `ADMIN` | `pages/categorias` | Category management: hierarchical tree, create/edit, guarded soft delete |
| `/gestion/ingredientes` | `STOCK`, `ADMIN` | `pages/ingredientes` | Ingredient management: CRUD with allergen badge, allergen filter and pagination |
| `/gestion/stock` | `STOCK`, `ADMIN` | `pages/gestion-stock` | Stock management: quantity adjustments and availability toggle |
| `/gestion/pedidos` | `PEDIDOS`, `ADMIN` | `pages/gestion-pedidos` | Order management panel: filterable table, search by number/client, detail with FSM actions |
| `/admin/usuarios` | `ADMIN` | `pages/admin-usuarios` | Admin users panel: list with search/filter/pagination, edit data and roles, activate/deactivate accounts |
| `/admin/metricas` | `ADMIN` | `pages/admin-metricas` | Admin metrics dashboard: KPIs (sales, orders, registered users), sales evolution, top products and order-state charts with date range and granularity filters |
| `/admin/configuracion` | `ADMIN` | `pages/admin-configuracion` | Admin configuration panel: typed inputs per key, client-side validation, dirty-only save, audit info and immediate effect on shipping cost |
| `*` | Public | `pages/not-found` | 404 rendered inside the shell |

Without a session a private route redirects to `/login` with `state.from`; after signing in the app
returns to that destination or, if it is missing or invalid, to the role home (`ADMIN` →
`/admin/metricas`, `STOCK` → `/gestion/productos`, `PEDIDOS` → `/gestion/pedidos`, `CLIENT` → `/`).
A session without the required role sees the 403 page (`pages/forbidden`) in place, without a
redirect.

---

## Testing

### Backend

The backend suite is a pytest integration suite that runs against a real PostgreSQL database (no
persistence mocks). It needs a dedicated test database; the runner migrates it automatically at the
start of the session:

```bash
createdb foodstore_test   # once
cd backend
# backend/.env must point TEST_DATABASE_URL at that database, e.g.
# TEST_DATABASE_URL=postgresql://user:password@localhost:5432/foodstore_test
pytest
```

Two delivery checks run as part of the suite:

- `tests/test_migrations.py` verifies the clean-machine sequence on a throwaway database it creates
  and drops (`alembic upgrade head` → `python -m app.db.seed` twice → `alembic downgrade -1` →
  `alembic upgrade head`), asserting the full schema, the seeded reference data and seed
  idempotency. It self-skips with an explicit reason when the database user cannot create
  databases.
- `tests/test_commit_hygiene.py` fails if any module outside `app/core/uow.py` calls
  `session.commit()`/`session.rollback()` directly (Unit of Work commit hygiene).

Coverage gate — the delivery check enforcing more than 60% line coverage of the `app` package:

```bash
pytest --cov --cov-report=term-missing --cov-fail-under=61
```

`backend/.coveragerc` scopes the measurement to `app` and omits the two entry points that run as
standalone commands (`app/server.py`, `app/db/seed.py`); those are verified behaviorally by
`tests/test_migrations.py` instead.

### Alembic verification (manual)

The same sequence the migration test automates can be run manually against any database:

```bash
cd backend
alembic upgrade head        # creates the full schema on an empty database
alembic downgrade -1        # reverses the latest migration
alembic upgrade head        # re-applies it
python -m app.db.seed       # loads reference data (idempotent)
```

### Frontend

```bash
cd frontend
npm test            # vitest suite (single run, incl. MSW integration tests)
npm run typecheck   # tsc --noEmit
npm run typecheck:e2e # tsc -p tsconfig.e2e.json --noEmit
npm run lint        # biome lint .
npm run format:check # biome format .
npm run build       # type-check + production build into dist/
npm run test:e2e    # Playwright E2E suite against real FastAPI + TEST_DATABASE_URL
```

> **E2E prerequisites:** run `npx playwright install chromium` once inside `frontend/` and ensure
> `TEST_DATABASE_URL` in `backend/.env` points to an isolated PostgreSQL test database (different
> from `DATABASE_URL`). `npm run test:e2e` automatically boots `python -m tests.e2e_server` and
> Vite on isolated ports (`18000` / `15173`).

---

## Screenshots

Captured from the running application (backend on `http://localhost:8000`, frontend on
`http://localhost:5173`) with the seeded admin account and demo catalog data.

| # | Route | Screen | Image |
|---|-------|--------|-------|
| 1 | `/login` | Login form | [`01-login.png`](docs/screenshots/01-login.png) |
| 2 | `/register` | Registration form | [`02-register.png`](docs/screenshots/02-register.png) |
| 3 | `/` | Public catalog with filters and skeletons | [`03-catalogo.png`](docs/screenshots/03-catalogo.png) |
| 4 | `/productos/:id` | Product detail with ingredients and allergens | [`04-producto-detalle.png`](docs/screenshots/04-producto-detalle.png) |
| 5 | `/carrito` | Cart with quantities and excluded ingredients | [`05-carrito.png`](docs/screenshots/05-carrito.png) |
| 6 | `/checkout` | Checkout steps (address / payment method / summary) | [`06-checkout.png`](docs/screenshots/06-checkout.png) |
| 7 | `/pedidos/:pedidoId` | Order detail with state timeline | [`07-pedido-detalle.png`](docs/screenshots/07-pedido-detalle.png) |
| 8 | `/pedidos` | My orders list | [`08-mis-pedidos.png`](docs/screenshots/08-mis-pedidos.png) |
| 9 | `/direcciones` | Delivery addresses | [`09-direcciones.png`](docs/screenshots/09-direcciones.png) |
| 10 | `/admin/metricas` | Metrics dashboard | [`10-admin-metricas.png`](docs/screenshots/10-admin-metricas.png) |
| 11 | `/admin/usuarios` | Admin users panel | [`11-admin-usuarios.png`](docs/screenshots/11-admin-usuarios.png) |
| 12 | `/admin/configuracion` | System configuration panel | [`12-admin-configuracion.png`](docs/screenshots/12-admin-configuracion.png) |
| 13 | `/gestion/pedidos` | Order management panel | [`13-gestion-pedidos.png`](docs/screenshots/13-gestion-pedidos.png) |
| 14 | `/gestion/stock` | Stock management | [`14-gestion-stock.png`](docs/screenshots/14-gestion-stock.png) |

---

## Delivery checklist

The course defines the delivery criteria twice: as system criteria (`CE-01`..`CE-14`) in
`docs/Descripcion.txt` and as a submission checklist (`CE-01`..`CE-14`, differently numbered) in
`docs/Integrador.txt` §13.1. Both lists are tracked here so nothing is verified in only one of them.

### System criteria (`docs/Descripcion.txt`)

| Criterion | Status | How to verify |
|-----------|--------|---------------|
| CE-01 Git repository with progressive history | Done | `git log --oneline` (conventional commits, one commit per change) |
| CE-02 README with clone/configure/run instructions | Done | Follow [Development setup](#development-setup) on a clean machine |
| CE-03 `.env.example` documenting every variable | Done | `backend/.env.example` (14 vars) and `frontend/.env.example` (2 vars) cover everything the code reads |
| CE-04 Migrations run cleanly on an empty database | Done (automated) | `pytest tests/test_migrations.py`, or the manual commands in [Testing](#testing) |
| CE-05 Documented seed script | Done (automated) | Same test asserts the seeded reference data and idempotency |
| CE-06 Backend runs and Swagger is accessible | Done | `python -m app.server`, then open `http://localhost:8000/docs` |
| CE-07 Frontend compiles and navigation works | Done | `npm run dev` (or `npm run build`) and navigate the routes above |
| CE-08 Full authentication flow | Done (automated) | Backend auth suite: register, login, refresh rotation, reuse revocation, logout |
| CE-09 Product CRUD with categories and ingredients | Done (automated) | Backend productos/categorias/ingredientes suites |
| CE-10 Full order flow with FSM and history | Done (automated) | Backend pedidos + order-fsm suites (invalid transitions, stock restoration, history) |
| CE-11 MercadoPago sandbox integration | Partially deferred | Backend payment contract is automated (webhook signature, idempotency); the end-to-end sandbox card payment needs a public webhook URL — see [Sandbox payment verification](#sandbox-payment-verification-mercadopago) |
| CE-12 Role-based access control | Done (automated) | rbac suite plus per-module authorization tests (`401`/`403` matrices) |
| CE-13 Snapshots and immutability | Done (automated) | Snapshots/order suites: orders keep price and address snapshots after source changes |
| CE-14 Persistent cart | Done (automated) | Frontend suite covers cartStore persistence; manual check: add items, refresh, logout/login |

### Submission checklist (`docs/Integrador.txt` §13.1)

| Item | Status | How to verify |
|------|--------|---------------|
| CE-01 Public GitHub repository link in the delivery | Manual | Submit the repository URL with the delivery |
| CE-02 README setup works on a clean machine | Done | [Development setup](#development-setup) |
| CE-03 `.env.example` complete with MercadoPago variables | Done | [Environment variables](#environment-variables) |
| CE-04 `alembic upgrade head` without errors | Done (automated) | `tests/test_migrations.py` |
| CE-05 `python -m app.db.seed` loads initial data | Done (automated) | `tests/test_migrations.py` (runs it twice) |
| CE-06 `npm install` + `npm run dev` without errors | Done | [3. Frontend](#3-frontend) |
| CE-07 `pip install -r requirements.txt` + server start without errors | Done | [2. Backend](#2-backend) — on Windows start with `python -m app.server` (see the note there) |
| CE-08 Swagger UI (`/docs`) accessible with all endpoints | Done | `http://localhost:8000/docs` |
| CE-09 Sandbox test payment works end-to-end | Deferred | Needs a publicly reachable webhook URL; see [Sandbox payment verification](#sandbox-payment-verification-mercadopago) |
| CE-10 Unit of Work without direct `service.session.commit()` | Done (automated) | `tests/test_commit_hygiene.py` |
| CE-11 Four typed Zustand stores with persistence | Done (automated) | Frontend suite covers `authStore`, `cartStore`, `paymentStore`, `uiStore` |
| CE-12 Screenshots of at least 10 distinct screens | Done | [Screenshots](#screenshots) (14 screens) |
| CE-13 Link to a 5-10 minute demo video in README | Manual (deferred) | Record the video and add the link here |
| CE-14 Public repository verified with a logged-out session | Manual | Open the repository URL in a private browser window before submitting |
| Bonus: pytest tests with coverage > 60% | Done (automated) | Coverage gate in [Testing](#testing) — measured total: **88.61%** |
| Bonus: deployed on Railway/Render/Fly.io with a public URL | Deferred | Out of scope of change 18 (deployment bonus, deferred by decision) |

---

## Sandbox payment verification (MercadoPago)

The backend payment contract (signature validation, querying the real status instead of trusting
the payload, duplicate/concurrent notification idempotency, `PENDIENTE -> CONFIRMADO` only on
`approved`) is verified automatically by the pagos test suite. This manual procedure exercises the
real MercadoPago sandbox gateway with a test card.

1. **Sandbox credentials.** In the MercadoPago developers panel create a test application and copy
   the sandbox access token and public key (they start with `TEST-`).
2. **Configure the environment.** In `backend/.env` set `MP_ACCESS_TOKEN` and `MP_PUBLIC_KEY` to
   the `TEST-` values, `MP_WEBHOOK_SECRET` to the application's webhook secret (required by the
   webhook endpoint), and optionally `MP_NOTIFICATION_URL` to
   `https://<public-backend>/api/v1/pagos/webhook` so created orders tell MercadoPago where to
   notify. In `frontend/.env` set `VITE_MERCADOPAGO_PUBLIC_KEY` to the sandbox public key (without
   it, `/pagar/:pedidoId` shows a configuration message instead of the card form).
3. **Create an order.** Log in as a client, add products to the cart and check out choosing
   MercadoPago as the payment method; the order is created in `PENDIENTE`.
4. **Pay with a test card.** Open the order's pay page (`/pagar/:pedidoId`) and fill the card form
   with one of MercadoPago's sandbox test cards (approved, rejected and pending-review variants
   exist; see the official MercadoPago developers documentation, section *Testing → Test cards*).
   Use any future expiration date and any CVV; the brick tokenizes the card in the browser and raw
   card data never reaches the backend.
5. **Expected result.** The app navigates to `/pagar/:pedidoId/resultado`, which polls the
   canonical payment status: an `approved` card moves the order to `CONFIRMADO` (stock is
   decremented and the state history records the `SISTEMA` transition); a `rejected` card shows the
   `mp_status_detail` with a retry link; `pending`/`in_process` keeps the order `PENDIENTE`.

**Webhook end-to-end (deferred).** For MercadoPago to deliver the notification, the backend must be
reachable at a public HTTPS URL. On a localhost-only setup the webhook step cannot fire; the
automated webhook suite covers the same behavior with a fake gateway. Full end-to-end webhook
verification is deferred together with deployment, which is out of scope of change 18.

---

## Development workflow (SDD)

Optional for running the application: this section is only needed to keep developing the project
through OpenSpec (OPSX) changes. Install the tooling once:

```bash
npm install -g @fission-ai/openspec        # OpenSpec CLI
npm install -g @anthropic-ai/claude-code   # agent tooling used during development
```

### Source documents

Before writing any code, read the three documents in `docs/`:

| File | Content |
|------|---------|
| `docs/Descripcion.txt` | Product vision, system actors, and technology stack |
| `docs/Integrador.txt` | Layered architecture, ERD, REST API, and design patterns |
| `docs/Historias_de_usuario.txt` | US-000 to US-076 with acceptance criteria and business rules |

These documents are the source of truth for the system. The agent reads them before each proposal.

### Change cycle

Every system change follows this cycle:

```
/opsx:explore   ->  think before committing (optional)
/opsx:propose   ->  generate proposal + design + tasks
/opsx:apply     ->  implement task by task
/opsx:archive   ->  sync specs and close the change
```

### Initialize OpenSpec (only when `openspec/` is missing)

```bash
npx @fission-ai/openspec@latest init
```

A fresh clone already ships the `openspec/` folder, so this step is normally unnecessary.

### Roadmap

The implementation roadmap of 18 changes (all completed and archived) lives in `docs/CHANGES.md`.
Synced capability specs live under `openspec/specs/`, and the archived changes with their
proposal/design/tasks artifacts under `openspec/changes/archive/`.

---

## Environment variables

Create `backend/.env` from `backend/.env.example`:

```env
DATABASE_URL=postgresql://user:password@localhost:5432/foodstore
SECRET_KEY=replace-with-a-random-secret-key-at-least-64-characters-long-0000000
ACCESS_TOKEN_EXPIRE_MINUTES=30
REFRESH_TOKEN_EXPIRE_DAYS=7
# MercadoPago Checkout API (Orders API) credentials and webhook configuration
MP_ACCESS_TOKEN=TEST-your-mercadopago-access-token
MP_PUBLIC_KEY=TEST-your-mercadopago-public-key
MP_WEBHOOK_SECRET=your-mercadopago-webhook-secret
MP_NOTIFICATION_URL=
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

MercadoPago variables: `MP_ACCESS_TOKEN` authenticates backend Orders API calls, `MP_PUBLIC_KEY`
is the sandbox public key kept for backend configuration parity, `MP_WEBHOOK_SECRET` validates
webhook signatures (required for the webhook), `MP_NOTIFICATION_URL` is optional and sent as the
order `notification_url` when set, and `VITE_MERCADOPAGO_PUBLIC_KEY` is the browser public key used
by the CardPayment brick.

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
