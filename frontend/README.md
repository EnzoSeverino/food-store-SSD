# Food Store v2 — Frontend

SPA de e-commerce y operación gastronómica para clientes, gestión operativa y administración.  
Volver al [README principal](../README.md) · **Live Demo:** https://food-store-sdd-app.vercel.app

## Stack

- **Core:** React 19, TypeScript (`strict: true`, `verbatimModuleSyntax: true`), Vite 8
- **UI & Estilos:** Tailwind CSS v4, Radix UI Select, Lucide React, Recharts
- **Estado & Data:** TanStack Query v5 (server state), TanStack Form, Zustand v5 (selectores atómicos), Axios (refresh single-flight)
- **Pagos & Auth:** `@mercadopago/sdk-react` (CardPayment Brick / Checkout Pro), Google Identity Services (`access_token` en memoria, `refresh_token` en cookie `HttpOnly`)
- **Calidad & Testing:** Biome 2.6, Vitest 5, Testing Library, MSW v3, Playwright E2E

## Arquitectura: FSD v2.1 pragmático + Atomic Thinking

```text
src/
├── app/        # Bootstrap, router, layouts, guards RBAC, providers, styles y structure.test.ts
├── pages/      # 20 rutas; estado/efectos en model/use-*-controller.ts y UI compuesta en ui/
├── widgets/    # app-shell (único bloque global transversal: AppShell, SidebarNav, UserMenu)
├── features/   # 14 interacciones de negocio reutilizables (auth, cart, checkout, payments, etc.)
└── shared/     # Infraestructura pura: api/ (cliente + DTOs), config/, lib/, stores/, ui/
```

### Decisiones pragmáticas
- **Sin capa `entities/` vacía:** los DTOs y llamadas CRUD viven en `shared/api/` y las reglas de flujo en `features/` y `pages/`, siguiendo FSD v2.1 (*"extract when needed"*).
- **Atomic Thinking sin taxonomía rígida:** `shared/ui/` agrupa primitivos puros (`Button`, `Select`, `Table`, `Modal`, `BackLink`, `ProductThumbnail`, etc.) sin subcarpetas `atoms/molecules/organisms`. Las páginas complejas separan lógica en `model/use-*-controller.ts` y delegan el markup en subcomponentes presentacionales en `pages/*/ui/`.
- **Error mapping consistente:** `collectFieldErrors` y `UNEXPECTED_OPERATION_MESSAGE` en `src/shared/lib/form-errors.ts` unifican la traducción de errores RFC 7807 en los formularios.
- **Límites verificados por test:** [`src/app/structure.test.ts`](src/app/structure.test.ts) bloquea cross-feature imports, deep imports que salteen `index.ts`, imports `model -> ui` y dependencias ascendentes entre capas. El grafo actual tiene **`0` ciclos**.

## Setup local

```bash
# Node.js 24 (ver .nvmrc)
cp .env.example .env
npm install
npm run dev       # http://localhost:5173
```

Variables de entorno en [`.env.example`](.env.example):

| Variable | Propósito |
|----------|-----------|
| `VITE_API_BASE_URL` | URL base absoluta de la API incluyendo `/api/v1` |
| `VITE_MERCADOPAGO_PUBLIC_KEY` | Public key para CardPayment Brick |
| `VITE_MERCADOPAGO_SANDBOX` | Opcional (`true` para cuentas de prueba `APP_USR-...` en sandbox) |
| `VITE_GOOGLE_CLIENT_ID` | OAuth Client ID para Google Sign-In (vacío oculta el botón) |

## Scripts y verificación

| Script | Comando | Uso |
|--------|---------|-----|
| `dev` | `npm run dev` | Servidor Vite en `:5173` |
| `build` | `npm run build` | `tsc --noEmit && vite build` |
| `typecheck` | `npm run typecheck` | Chequeo TypeScript estricto de la app |
| `typecheck:e2e` | `npm run typecheck:e2e` | Chequeo TypeScript de Playwright E2E |
| `lint` | `npm run lint` | Biome lint (`0` errores, `0` warnings) |
| `format:check` | `npm run format:check` | Biome format (LF normalizado vía `../.gitattributes`) |
| `test` | `npm test` | Suite Vitest + MSW (`structure.test.ts` incluido) |
| `test:e2e` | `npm run test:e2e` | 5 flujos Playwright E2E en Chromium |

### Baseline verificado
- `typecheck` + `typecheck:e2e` + `build`: **`0` errores**
- `biome lint .` + `biome format .`: **`0` errores · `0` warnings**
- `vitest run`: **142/142 archivos · 987/987 tests passed**
- `playwright test` (`01`–`05`): **5/5 passed**

> **Primera vez con E2E:** ejecutar `npx playwright install chromium`. El runner levanta backend y frontend aislados contra `TEST_DATABASE_URL` en los puertos `18000` / `15173`.
