# Proposal

## Why

El repositorio no tiene frontend: `frontend/` contiene solo `.env.example` y `.gitkeep`. La mayoría de los changes restantes agrega pantalla, y ninguno puede construirse sin un runtime de cliente: router, cliente HTTP, estado compartido y primitivas de UI.

El contrato que consume el cliente acaba de quedar fijado en `01` (prefijo `/api/v1` y envelope RFC 7807). Tipar `shared/api` ahora, contra ese contrato, evita que `03`, `04` y `05` inventen cada uno su propio fetch, su propio manejo de 401 y su propio formato de error.

## What Changes

- **Toolchain**: Vite 8 + React 19 + TypeScript 7 en modo `strict`, sobre Node ≥22.12 y npm. Sin `baseUrl` (eliminado en TS 7); alias `@/*` con `paths` relativo al `tsconfig`.
- **Estructura FSD**: `frontend/src/` con las seis capas que exige `US-000` (`app/`, `pages/`, `widgets/`, `features/`, `entities/`, `shared/`), alias único `@/*` y reglas de import entre capas.
- **Estilos**: Tailwind 4 vía `@tailwindcss/postcss` (sin `tailwind.config.js`, sin `autoprefixer`), tokens de tema en CSS y modo oscuro por clase.
- **Router**: `react-router-dom` 7 con `createBrowserRouter`, árbol público (`/`, `/login`, `/register`) y privado (`/perfil`), layouts con `Outlet` y página 404. Sin guards: llegan en `04`.
- **Estado del servidor**: TanStack Query 5 con `QueryClient` único, defaults de `staleTime`, `retry` selectivo por status y `refetchOnWindowFocus` desactivado.
- **Cliente HTTP**: instancia Axios con `VITE_API_BASE_URL`, interceptor de request que adjunta el access token del store, interceptor de response que mapea RFC 7807 a un error tipado y punto de extensión `onUnauthorized` para que `04` enchufe el refresh.
- **Contrato tipado**: `ProblemDetails`, `FieldError` y `ApiError`; se preservan `type`, `title`, `status`, `detail`, `instance` y `errors[{field, message}]`. Respuestas no conformes o fallos de red se normalizan a un `ApiError` sintético.
- **Estado del cliente**: cuatro stores Zustand 5 (`authStore`, `cartStore`, `paymentStore`, `uiStore`) con las acciones, selectores y política de persistencia de `US-000e`.
- **UI base**: `Button`, `Input`, `Modal`, `Skeleton`, `Toast` en `shared/ui`, accesibles por teclado, más `cn` y un `Toaster` que recibe props (no lee stores).
- **Configuración**: `shared/config/env.ts` valida el entorno al arrancar y muestra una pantalla de error explícita en lugar de montar una app rota. `.env.example` pasa a `VITE_API_BASE_URL` y `VITE_MERCADOPAGO_PUBLIC_KEY`.
- **Tests**: Vitest 5 + jsdom + Testing Library, con adapter falso de Axios (sin `msw`) y reset de stores entre tests.

## Capabilities

### New Capabilities
- `frontend-core`: runtime del SPA — arranque por entorno, árbol de rutas público/privado, cliente HTTP con Bearer y mapeo RFC 7807, y primitivas de UI accesibles.
- `client-state`: estado del cliente — sesión persistida, carrito persistido con totales, checkout transitorio, preferencias de interfaz y granularidad de suscripción.

### Modified Capabilities
Ninguna: `openspec/specs/` está vacío, este es el primer change que crea specs de frontend.

## Impact

- **Código**: crea `frontend/` completo (app, router, `shared/api`, `shared/stores`, `shared/ui`, tests). No toca `backend/`.
- **Contrato consumido**: `/api/v1` y RFC 7807 definidos en `01`. `shared/api` es el único punto que conoce ese contrato.
- **Dependencias**: `react` 19, `react-dom` 19, `react-router-dom` 7, `@tanstack/react-query` 5, `@tanstack/react-form` 1, `zustand` 5, `axios` 1, `recharts` 3, `tailwindcss` 4, `@tailwindcss/postcss` 4, `@mercadopago/sdk-js` 0.x, `clsx` 2, `tailwind-merge` 3. Dev: `vite` 8, `@vitejs/plugin-react-swc` 4, `typescript` 7, `vitest` 5, `jsdom`, `@testing-library/react` 16, `@testing-library/user-event`, `@testing-library/jest-dom`, `@types/react`, `@types/react-dom`, `@types/node`.
- **Configuración**: `.env.example` renombra `VITE_API_URL` → `VITE_API_BASE_URL` (incluye `/api/v1`) y `VITE_MP_PUBLIC_KEY` → `VITE_MERCADOPAGO_PUBLIC_KEY`. Un `.env` local con los nombres viejos deja de funcionar y hay que renombrarlo a mano (no se commitea).
- **Precedencia documental**: `US-000`, `US-000c` y `US-000e` mandan sobre el comportamiento; `docs/CHANGES.md` manda sobre el alcance de este change.
- **Desvíos deliberados**:
  - `US-000c` pide refresh automático con reintento en el interceptor de respuesta. Este change entrega solo el punto de extensión `onUnauthorized`; el refresh con cola de requests aterriza en `04`, como ya fija `CHANGES.md`. Sin `/auth/refresh` (que llega en `03`) no hay contrato que probar y el código se reescribiría.
  - `US-000c` dice "purging con PostCSS". Tailwind 4 detecta el contenido automáticamente y elimina las clases no usadas en build, sin `content` globs ni `autoprefixer`.
  - `US-000c` lista las dependencias de runtime; se agregan `clsx` y `tailwind-merge` para componer clases en `shared/ui` sin conflictos (ver design D8).
  - `widgets/` se crea vacío porque `US-000` lo exige; no se usa hasta que exista un widget real.
  - `@mercadopago/sdk-js` se instala pero no se inicializa; se usa en `14`.
  - `VITE_MERCADOPAGO_PUBLIC_KEY` es opcional en runtime porque este change no cobra.

## Fuera de alcance

- Login, registro y cualquier pantalla de negocio (`03` en adelante).
- Guards de autenticación y de rol, y shell autenticado (`04`).
- Refresh token con cola de requests (`04`).
- Inicialización del SDK de MercadoPago (`14`).
- ESLint, Prettier y CI: ninguna historia de este change los pide.
