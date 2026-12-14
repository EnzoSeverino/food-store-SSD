# Integration verification — 04-app-shell-role-navigation

Recorded on 2026-12-13 against the local FastAPI backend (`http://localhost:8000/api/v1`)
and the Vite dev server (`http://localhost:5173`).

## Method

- Backend started with `python -m app.server` from `backend/` (real PostgreSQL, real Auth
  module, in-memory rate limiter reset before each run).
- Browser: Microsoft Edge `--headless=new`, driven over the Chrome DevTools Protocol with a
  throwaway Node script (no new project dependencies). The script fills the real login form,
  clicks the real controls, reads `location.pathname`, `document.body.innerText` and the
  persisted `food-store-auth` entry from `localStorage`.
- Frontend fixtures created directly in the local dev database (idempotent script, password
  `Smoke1234!`): `stock@foodstore.com` (STOCK), `pedidos@foodstore.com` (PEDIDOS),
  `cliente@foodstore.com` (CLIENT). ADMIN is the seeded `admin@foodstore.com`.
  The backend only mounts the Auth router, so role menus and guards are exercised client-side;
  there is no second API surface to hit for a 403 response.

## 5.2 — Smoke against the real API

| # | Scenario | Expected | Result |
|---|----------|----------|--------|
| 1 | Anonymous at `/` | Shell with Catálogo, Iniciar sesión, Crear cuenta; no session controls | PASS |
| 2 | Anonymous at `/perfil` | Redirect to `/login` | PASS |
| 3 | Login ADMIN | Home `/admin/metricas`; menu shows Usuarios, Métricas, Configuración plus every CLIENT/STOCK/PEDIDOS option | PASS |
| 4 | Logout from `/admin/metricas` | Session empty, anonymous menu, ends on `/` | PASS (after the fix below) |
| 5 | Login STOCK | Home `/gestion/productos`; only Productos, Categorías, Ingredientes, Stock | PASS |
| 6 | Login CLIENT, then open `/gestion/productos` | Menu of the CLIENT role; route renders "Acceso denegado" (403 screen) and the URL does not change | PASS |
| 7 | Login PEDIDOS | Home `/gestion/pedidos`; only Panel de Pedidos | PASS |
| 8 | Post-auth redirect | `postAuthPath` sends each role to its home priority; an intercepted private URL is honoured after login | PASS |

US-075 and US-076 acceptance criteria match: per-role menus, anonymous menu, private route
redirect to login, and a 403 screen for an authenticated user without the required role.

## 5.3 — Expiration flow

| # | Scenario | Expected | Result |
|---|----------|----------|--------|
| 9 | Persisted session with an invalid access token and a valid refresh token, reload `/perfil` | Exactly one `/auth/refresh`, tokens rotated, `/perfil` still rendered, no `/login` navigation | PASS |
| 10 | Same but with an invalid refresh token | Session cleared and exactly one navigation to `/login` | PASS |
| 11 | Revoked refresh token against the API (rotated token reused, and token revoked by `POST /auth/logout`) | `POST /auth/refresh` answers `401` | PASS |

## Bug found and fixed during 5.2

Logout from a private route could end on `/login` instead of `/`. `navigate('/')` is a React
transition, so the session clear (`useLogout` → `finally`) could commit while `RequireAuth` was
still mounted on the private route, and its redirect won the race. Verified with a 20 ms trace:
path jumped from `/admin/metricas` to `/login` with an already empty session, and
`/` appeared later or never.

Fix: `AppShellLayout.handleLogout` records the pending logout and navigates to `/`; the
revocation + session clear now run from an effect that only fires once the public location has
committed. The trace after the fix shows `/` with an authenticated session first, then the
session clearing on `/`.

Regression coverage: `src/app/layouts/app-shell-layout.test.tsx` mounts the real `RequireAuth`
around the private route and asserts the app ends on `/` without rendering the login page, both
for a successful and for a failed revocation request.

## Automated suite

`npm run typecheck`, `npm test` (43 files / 268 tests before the last additions) and
`npm run build` green in `frontend/`. See the final task report for the post-fix counts.
