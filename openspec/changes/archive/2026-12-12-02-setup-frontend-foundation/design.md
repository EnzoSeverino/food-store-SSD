# Design

## Context

Ver `proposal.md` — Why. Restricciones que moldean el diseño:

- El repo no tiene código de frontend: `frontend/` solo tiene `.env.example` y `.gitkeep`. No hay decisiones previas que respetar.
- `US-000` fija FSD con seis capas (`app/`, `pages/`, `widgets/`, `features/`, `entities/`, `shared/`); `US-000c` y `US-000e` fijan dependencias, stores y claves de persistencia.
- `01` ya fijó el contrato consumido: prefijo `/api/v1`, envelope RFC 7807 con `errors[{field,message}]` y 400 (nunca 422) para validación.
- `docs/CHANGES.md` fija el alcance de `02` y manda el refresh con cola de requests a `04`.
- La UI se escribe en español (es-AR); identificadores, archivos y comentarios en inglés, como el resto del repo.

## Goals / Non-Goals

**Goals:**

- Dejar una SPA ejecutable con una sola configuración de entorno y un único punto de contacto con la API.
- Fijar el árbol de rutas y el layout donde `03`/`04` enchufan login y guards sin mover páginas.
- Dejar los cuatro stores con el contrato exacto de `US-000e`, listos para que `03`, `10` y `14` los consuman.
- Entregar primitivas de UI accesibles y testeables en jsdom, sin dependencias de componentes externos.

**Non-Goals:**

- Autenticación funcional: no hay login, refresh ni guards.
- Datos de negocio: ninguna query real ni endpoint propio.
- Lógica de negocio del carrito (stock, precios vigentes): solo estructura, cantidades y totales.
- SSR, PWA, i18n, temas múltiples, ESLint/Prettier y CI.

## Decisions

### D1. Toolchain y versiones

Versiones verificadas contra el registry de npm el 2026-12-11:

| Paquete | Versión | Nota |
|---|---|---|
| `react` / `react-dom` | 19.3.1 | |
| `vite` | 8.4.2 | engines `^20.19.0 \|\| >=22.12.0` |
| `@vitejs/plugin-react-swc` | 4.3.3 | peer `vite ^4 \|\| ^5 \|\| ^6 \|\| ^7 \|\| ^8` |
| `typescript` | 7.0.2 | compilador nativo |
| `react-router-dom` | 7.18.7 | peer `react >=18` |
| `@tanstack/react-query` | 5.108.7 | |
| `@tanstack/react-form` | 1.33.6 | instalado para `03` |
| `zustand` | 5.1.0 | peer `react >=18` |
| `axios` | 1.22.0 | |
| `tailwindcss` / `@tailwindcss/postcss` | 4.3.5 | |
| `vitest` | 5.1.2 | engines `^22.12.0 \|\| ^24.0.0 \|\| >=26.0.0`; peer `vite ^6.4 \|\| ^7 \|\| ^8` |
| `jsdom` | 31.2.0 | |
| `@testing-library/react` | 16.3.3 | peer `react ^18 \|\| ^19` |
| `@mercadopago/sdk-js` | 0.0.3 | solo se instala |
| `recharts` | 3.11.3 | solo se instala |

- **Node**: `engines` copia el rango de Vitest (`^22.12.0 || ^24.0.0 || >=26.0.0`) y `.nvmrc` fija `24`. Vite 8 ya exige `>=22.12`; declarar el rango de Vitest evita que Node 25 instale y falle después.
- **TypeScript 7**: el compilador es nativo y ya no expone la API de JavaScript. No se agrega ESLint con reglas type-aware en este change porque depende de esa API; el tipado se verifica con `tsc --noEmit`. `baseUrl` fue eliminado: el alias va en `paths` relativo al `tsconfig` (`"@/*": ["./src/*"]`). `strict` es el default, se declara igual para que quede explícito.
- **Alternativa TS 6**: si un plugin rompe con TS 7, se fija `typescript@6` sin cambiar código; se documenta como fallback en Riesgos, no como decisión preventiva.
- **Sin `tsconfig` por referencias**: un solo `tsconfig.json` que incluye `src`, `vite.config.ts` y `vitest.config.ts`, con `lib` DOM + ES2023. Evita depender de `tsc -b`, cuyo comportamiento en el compilador nativo no agrega valor para un proyecto de este tamaño.

### D2. Estructura FSD

```
frontend/
├── index.html                 # lang="es", #root
├── package.json
├── postcss.config.mjs
├── tsconfig.json
├── vite.config.ts
├── vitest.config.ts
├── .env.example
└── src/
    ├── main.tsx               # llama a bootstrap()
    ├── vite-env.d.ts          # ImportMetaEnv
    ├── app/
    │   ├── bootstrap.tsx      # env → ConfigError o AppProviders
    │   ├── App.tsx
    │   ├── router.tsx         # routes + createAppRouter()
    │   ├── providers/         # query-client, app-providers, theme-sync
    │   └── styles/index.css   # @import "tailwindcss" + @theme
    ├── pages/
    │   ├── home/
    │   ├── login/
    │   ├── register/
    │   ├── perfil/
    │   └── not-found/
    ├── widgets/               # vacío (US-000)
    ├── features/              # vacío hasta 03
    ├── entities/              # vacío hasta 03
    └── shared/
        ├── api/               # client, problems, index
        ├── config/            # env
        ├── lib/               # cn
        ├── stores/            # auth, cart, payment, ui
        └── ui/                # button, input, modal, skeleton, toast
```

- **Capas y dirección de imports**: `app → pages → widgets → features → entities → shared`. `shared` no importa capas superiores; una slice no importa otra slice de su misma capa. Se verifica por revisión y por un test que importa cada slice por su `index.ts`.
- **API pública por slice**: cada slice expone `index.ts`. Los consumidores importan `@/pages/home`, nunca `@/pages/home/ui/HomePage`.
- **Alias único `@/*`**: un solo alias a `src/`, no uno por capa. Menos configuración y el mismo resultado de boundary.
- **Stores en `shared/stores`**: `US-000e` lo permite explícitamente. FSD estricto los ubicaría en `entities/session` / `entities/cart`, pero en `02` no existe ninguna entidad y crearlas vacías agrega capas sin consumidor. `cartStore` puede graduarse a `entities/cart` en `10` si incorpora reglas de producto.
- **Páginas placeholder**: `home`, `login`, `register`, `perfil` son cascarones con `index.ts`. `03` reemplaza el contenido de login/registro, `05` el de perfil y `04` agrega el shell. El router no cambia de forma.

### D3. Router

- `createAppRouter()` construye `createBrowserRouter(routes)` y se invoca desde `bootstrap` solo si el entorno es válido; el array `routes` se exporta aparte para poder montarlo con `createMemoryRouter` en tests. Ningún módulo crea un router al importarse.
- Árbol:

```tsx
export const routes: RouteObject[] = [
  {
    element: <PublicLayout />,
    children: [
      { path: '/', element: <HomePage /> },
      { path: '/login', element: <LoginPage /> },
      { path: '/register', element: <RegisterPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
  {
    element: <PrivateLayout />,
    children: [{ path: '/perfil', element: <PerfilPage /> }],
  },
]
```

- `PublicLayout` y `PrivateLayout` renderizan `<Outlet />`. En `02` el layout privado no autentica: `04` lo envuelve con el guard y le agrega navbar/sidebar. La ruta `*` vive en el árbol público para que un 404 siempre tenga header.
- Imports estáticos de páginas. El code splitting por ruta se posterga: con cinco páginas vacías no hay nada que partir y agrega `Suspense` a los tests.

### D4. Entorno y bootstrap

`shared/config/env.ts` separa parseo puro de carga:

```ts
export type EnvResult =
  | { ok: true; env: { apiBaseUrl: string; mpPublicKey?: string } }
  | { ok: false; variable: 'VITE_API_BASE_URL'; reason: string }

export function parseEnv(source: Record<string, string | undefined>): EnvResult
export function loadEnv(): EnvResult   // parseEnv(import.meta.env)
```

Reglas:

- `VITE_API_BASE_URL` obligatoria. Se valida con `new URL()` y protocolo `http`/`https`; se recortan las barras finales para que `baseURL` no genere `//`. No se exige que el path termine en `/api/v1`: en despliegue puede haber un proxy con otro prefijo.
- `VITE_MERCADOPAGO_PUBLIC_KEY` opcional; si está vacía se trata como ausente.
- `main.tsx` llama `bootstrap()` antes de montar React. Si `loadEnv()` falla, `bootstrap` renderiza `ConfigError` con `variable` y `reason` en español, sin montar `RouterProvider` ni crear el `QueryClient`. Es más útil que un throw silencioso en consola: el error se ve en pantalla y el test puede afirmar que el router no se montó.
- `vite-env.d.ts` declara `ImportMetaEnv` para que `import.meta.env.VITE_*` esté tipado.
- Sin `zod`: son tres variables y una validación de URL. Agregar una librería de esquemas por esto no se justifica.

### D5. Cliente HTTP y punto de extensión de 401

`shared/api/client.ts` expone una factory y un singleton:

```ts
export function createApiClient(options: {
  baseURL: string
  getAccessToken: () => string | null
  onUnauthorized?: (error: ApiError, config: RetryableConfig) => Promise<boolean> | boolean
}): AxiosInstance
```

- `baseURL` sale de `env.apiBaseUrl`; `timeout: 15_000`. Un timeout de red se normaliza igual que un fallo de conexión.
- **Request**: lee `useAuthStore.getState().accessToken` en cada llamada (no captura el token al crear el cliente) y setea `Authorization` solo si existe.
- **Response error**: convierte con `toApiError`. Si `status === 401` y `config._retry !== true`:
  1. Si no hay `onUnauthorized`, se limpia la sesión y se rechaza.
  2. Si hay, se invoca con el error y la config. Si devuelve `true`, se marca `_retry = true` y se reintenta; si devuelve `false`, se rechaza.
  3. Un 401 en un request ya reintentado se rechaza siempre. El flag vive en la config, así que no hay estado global de reintentos.
- `setUnauthorizedHandler(handler | null)` permite que `04` registre el refresh con cola sin tocar call sites. En `02` el handler por defecto es `() => { useAuthStore.getState().logout(); return false }`.
- **Por qué no interceptar dentro del store**: el store no conoce Axios ni debe crear dependencias circulares. El cliente importa el store (permitido: `shared` → `shared`), no al revés.
- **Por qué no refresh en `02`**: `03` todavía no expone `/auth/refresh`. Un refresh especulativo se probaría contra un mock y se reescribiría en `04`; `CHANGES.md` ya asignó ese trabajo.

### D6. Normalización de Problem Details

`shared/api/problems.ts` define:

```ts
export interface FieldError { field: string; message: string }
export interface ProblemDetails {
  type: string; title: string; status: number
  detail?: string; instance?: string; errors?: FieldError[]
}
export class ApiError extends Error {
  status: number; type: string; title: string
  detail?: string; instance?: string; errors: FieldError[]; cause?: unknown
}
```

- `toApiError(error: unknown)` acepta `AxiosError` con respuesta y valida el cuerpo: solo se aceptan strings en `type`/`title`, número en `status` y `errors` como array; los elementos sin `field` o `message` string se descartan. Nunca se hace spread del cuerpo crudo: un `type` ausente no puede quedar como `undefined`.
- Fallbacks: sin respuesta → `status: 0`, `type: 'urn:foodstore:error:network'`, `title: 'No se pudo conectar con el servidor'`. Con respuesta no conforme → `status` HTTP real, `type: 'urn:foodstore:error:unexpected'`, `title` genérico según status.
- `errors` siempre es array (vacío si no hay), para que la UI no tenga que comprobar `undefined`.
- El `title` de fallback y los mensajes visibles se escriben en español; el `type` sigue la URN del backend.

### D7. TanStack Query

`QueryClient` único en `app/providers/query-client.ts`:

```ts
defaultOptions: {
  queries: {
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    retry: (failureCount, error) =>
      isApiError(error) && error.status >= 500 && failureCount < 2,
  },
  mutations: { retry: 0 },
}
```

- No se reintentan 4xx: un 400/401/403/404/429 no mejora reintentando y multiplica el rate limiting del backend.
- `staleTime` de 30 s: los catálogos cambian poco; las pantallas que necesiten frescura (stock, precios del carrito) lo pisan por query.
- `refetchOnWindowFocus: false`: evita ráfagas al volver a la pestaña; `04` puede activarlo por query.
- El `QueryClient` se crea en el módulo de providers, no en cada render. `AppProviders` acepta `router` y `queryClient` opcionales para que los tests inyecten un `createMemoryRouter` y un cliente aislado. La invalidación al cerrar sesión (`queryClient.clear()`) se cablea en `04`, cuando existan queries y el shell; en `02` no hay datos cacheados que filtrar. Queda anotado en Riesgos.

### D8. Sistema de UI

- `cn(...)` = `twMerge(clsx(...))` en `shared/lib/cn.ts`. Sin esto, un `className` del consumidor no puede pisar un `px-4` del componente. `clsx` y `tailwind-merge` son las dos únicas dependencias fuera de la lista de `US-000c`.
- **Button**: variantes `primary | secondary | ghost | danger`, tamaños `sm | md | lg`, `loading` deshabilita y muestra spinner con `aria-busy`, `type="button"` por defecto. Las variantes devuelven strings literales (Tailwind no genera clases construidas en runtime).
- **Input**: recibe `label`, `error`, `hint`; genera `id` con `useId`, enlaza `aria-describedby` al error/hint y marca `aria-invalid`. `forwardRef` para que `03` lo use con TanStack Form.
- **Modal**: implementación propia con `createPortal`, `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, foco inicial en el primer elemento focuseable, ciclo de Tab/Shift+Tab, cierre con Escape y click en backdrop, bloqueo de scroll del `body` y restauración del foco al disparador. **Se descarta `<dialog>` nativo**: jsdom no implementa `show()`/`close()` de forma confiable (issue #3294), y un polyfill en `setup.ts` convertiría los tests de Escape y focus trap en tests del polyfill. La implementación propia es testeable de verdad; se revisa el día que jsdom lo soporte.
- **Skeleton**: `aria-hidden="true"`, `animate-pulse`, tamaño por props. No se anuncia porque no aporta información.
- **Toast**: presentacional, recibe `toast`, `onDismiss` y `duration`; usa `role="status"` y `aria-live="polite"`; el temporizador vive en el componente y se limpia al desmontar. `Toaster` recibe `toasts` y `onDismiss` por props y se monta en `app`; no lee el store, para no crear un import cruzado dentro de `shared`.

### D9. Stores Zustand

Los stores persistidos usan `create<State>()(persist(...))`, `version: 1`, `storage: createJSONStorage(() => localStorage)` y `partialize` explícito.

- **authStore** (`food-store-auth`): persiste `accessToken`, `refreshToken` y `user`. Acciones `login`, `logout`, `updateTokens`; derivaciones `isAuthenticated()` y `hasRole(role)` como métodos (contrato de `US-000e`), más hooks `useIsAuthenticated()` y `useHasRole(role)` que suscriben a un booleano. `logout` no toca otros stores.
- **cartStore** (`food-store-cart`): `CartItem { productoId, producto: { id, nombre, precio, imagenUrl? }, cantidad, personalizacion: { exclusiones: number[]; nota?: string } | null }`. Clave de fusión `${productoId}|${exclusiones ordenadas}|${nota ?? ''}`. `totalPrice` suma `Math.round(precio * 100) * cantidad` y divide por 100 al final: el precio se expone como número decimal (el string de `NUMERIC` se convierte en el boundary de `08`), pero la aritmética se hace en centavos.
- **paymentStore** (sin persist): `checkoutStep`, `preferenceId`, `paymentStatus`, `error`; acciones de `US-000e` más `resetPayment`.
- **uiStore** (`food-store-ui`): persiste solo `theme`; `sidebarOpen` y `toasts` en memoria. `pushToast` recorta a tres. El tema inicial sale del storage o de `matchMedia('(prefers-color-scheme: dark)')`, con guarda para jsdom.
- **Sincronización del tema**: el store no toca el DOM. `app/providers/theme-sync.tsx` lee `theme` y alterna `.dark` en `document.documentElement`; así el store queda puro y testeable y la clase sigue la rehidratación.
- **Selectores**: `useStore(s => s.campo)` con resultados primitivos; no se usa `useStore()` completo ni `useShallow` salvo que una selección devuelva un objeto nuevo (se evita devolver objetos desde selectores).

### D10. Tailwind 4

- `postcss.config.mjs` con `{ plugins: { '@tailwindcss/postcss': {} } }`. Sin `postcss-import` ni `autoprefixer`: v4 los incluye.
- `src/app/styles/index.css`: `@import "tailwindcss";`, `@custom-variant dark (&:where(.dark, .dark *));` y tokens de marca en `@theme`.
- Sin `tailwind.config.js`: la detección de contenido es automática y respeta `.gitignore`. Si aparecen clases sueltas en docs o fixtures, se excluyen con `@source not`.
- Regla de equipo: ninguna clase se construye con template literals (`bg-${color}-500` no se genera). Las variantes de componentes devuelven strings completos.

### D11. Tests

- Vitest 5 con `environment: 'jsdom'`, `setupFiles: ['src/test/setup.ts']`, `restoreMocks: true`, `clearMocks: true`. `jest-dom` se registra en el setup.
- `src/test/reset-stores.ts` exporta `resetStores()`: restaura cada store a su estado inicial con `setState(initial, true)` y limpia `localStorage`. Se llama en `beforeEach`; sin esto, `persist` filtra estado entre tests.
- **HTTP**: `createApiClient` acepta un adapter, así que los tests inyectan `async (config) => ({ status, data, headers, config })` y afirman sobre `config.headers`. No se agrega `msw`: el adapter cubre lo que este change necesita (headers, 401, reintento) sin un servidor ni handlers.
- **Router**: `createMemoryRouter(routes, { initialEntries })` sobre `routes`, no sobre el router de browser.
- **Stores**: se prueba el estado con `useStore.getState()` y la rehidratación sembrando `localStorage` antes de importar el store (`vi.resetModules()`) o llamando `persist.rehydrate()`.
- **Componentes**: `@testing-library/react` + `user-event`. Modal y Toast con fake timers cuando corresponde.

### D12. Scripts

```json
{
  "dev": "vite",
  "build": "tsc --noEmit && vite build",
  "preview": "vite preview",
  "typecheck": "tsc --noEmit",
  "test": "vitest run",
  "test:watch": "vitest"
}
```

`vite.config.ts` fija `server.port: 5173` y `strictPort: true`: si el puerto está ocupado, falla en vez de arrancar en 5174, que es lo que afirma el criterio de aceptación de `US-000c`.

## Risks / Trade-offs

| Riesgo | Mitigación |
|---|---|
| TypeScript 7 no expone la API de JavaScript y el ecosistema de lint type-aware aún no la soporta | No se agrega ESLint en este change; `tsc --noEmit` cubre el tipado. Si un plugin del build falla, se fija `typescript@6` sin tocar código |
| Vite 8 es una major reciente | Los peers de `@vitejs/plugin-react-swc` y `vitest` cubren `^8`; si una integración rompe, se fija Vite 7 (mismo config) |
| Vitest 5 no declara soporte para Node 25 | `engines` copia su rango exacto y `.nvmrc` fija 24 |
| Tailwind 4 no genera clases construidas en runtime | Regla explícita en D10 y variantes con strings literales; verificación en build |
| El Modal propio puede degradar accesibilidad frente a `<dialog>` | Tests de foco inicial, ciclo de Tab, Escape y restauración; verificación manual con teclado en la tarea 5.3. Se reevalúa `<dialog>` cuando jsdom lo implemente |
| Tokens en `localStorage` son exfiltrables por XSS | Decisión de `US-000e`/`03`; no se loguean tokens y `18` agrega CSP. Se documenta, no se cambia el contrato |
| El caché de Query no se limpia al cerrar sesión hasta `04` | En `02` no hay queries; `04` cablea `queryClient.clear()` en el flujo de logout. Ninguna página de `03` debe cachear datos de usuario sin ese cableado |
| `@mercadopago/sdk-js@0.0.3` no tiene señal de versionado | Se instala y no se usa; `14` verifica el paquete vigente antes de integrar |
| El 401 sin refresh deja al usuario en la ruta actual | Comportamiento esperado hasta `04`, que agrega redirect a login; el test 7.1 fija el límite para que el cambio de `04` sea visible |

## Migration Plan

Proyecto greenfield, sin datos ni usuarios que migrar.

1. Scaffold + toolchain + Tailwind + entorno.
2. Providers, router y páginas placeholder.
3. Cliente HTTP y normalización de errores.
4. UI base.
5. Stores y sincronización de tema.
6. Integración: suite completa, build y verificación manual.

Rollback: el change solo agrega `frontend/`; revertir el commit de scaffold deja el repo como está hoy (`frontend/.env.example` + `.gitkeep`). El `.env` local no se versiona: quien tenga uno con `VITE_API_URL` debe renombrarlo a mano.

## Open Questions

- ¿`cartStore` se gradúa a `entities/cart` en `10`? No cambia specs ni tareas de `02`.
- ¿`@mercadopago/sdk-js` sigue siendo el paquete correcto en `14`, o conviene `@mercadopago/sdk-react`? Se decide al integrar el checkout.
- ¿ESLint/Prettier entran en `18` o en un change propio? No bloquea nada de `02`.
