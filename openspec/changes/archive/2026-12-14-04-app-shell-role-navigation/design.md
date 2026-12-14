# Design

## Context

Ver `proposal.md` para la motivación. El estado heredado que condiciona el diseño:

- El router (`app/router.tsx`) declara dos árboles: `PublicLayout` (`/`, `/login`, `/register`, `*`) y `PrivateLayout` (`/perfil`). `PrivateLayout` hoy solo envuelve con un `div` y no tiene navegación.
- `shared/api/client.ts` ya normaliza errores, propaga el access token desde `authStore`, expone `setUnauthorizedHandler` (sin cablear) y reintenta una vez cuando el handler devuelve `true`. Un `401` sin handler limpia la sesión y no redirige.
- `authStore` persiste tokens y usuario (`AuthUser` con `id`, `nombre`, `email`, `roles`), expone `isAuthenticated`/`hasRole` y `updateTokens`; no tiene una acción para actualizar solo el usuario.
- `features/auth` ya resuelve login/registro con `updateTokens` → `GET /auth/me` → `login(tokens, user)`, y logout revoca y limpia el store en `finally`. Las páginas navegan a `/` al completar la sesión.
- `uiStore` ya tiene `sidebarOpen`, `toggleSidebar`, `setSidebarOpen`, toasts no bloqueantes y tema persistido; `sidebarOpen` no se persiste.
- `Toaster` ya se anuncia con `aria-live` y no mueve el foco; `pages/not-found` y `pages/perfil` existen como placeholders.
- Los tests `router.test.tsx`, `navigation.test.tsx` y `unauthorized-seam.test.tsx` documentan el árbol de rutas y el comportamiento previo al handler; el último advierte explícitamente que el change 04 lo actualiza.
- Stack fijo: React 19, React Router 7, TanStack Query 5, Zustand 5, Axios, Vitest + Testing Library. FSD con capas `app`, `widgets`, `pages`, `features`, `shared`. Sin dependencias nuevas.

## Goals / Non-Goals

**Goals:**

- Un shell único y una tabla de rutas explícita que sirva de contrato para los próximos nueve changes de features.
- Guards de autenticación y rol derivados de la misma matriz de roles que el menú, sin duplicar listas.
- Un pipeline de `401` determinista: una renovación por ráfaga, un reintento por petición, cero bucles y una sola redirección al expirar.
- Rehidratación de usuario/roles sin bloquear el primer render y sin destruir la sesión por un fallo de red.
- Errores globales con un único punto de traducción y sin duplicar lo que los formularios ya muestran.

**Non-Goals:**

- Contenido real de catálogo, carrito, pedidos, direcciones, gestión o administración: solo se reservan rutas y placeholders.
- Autorización real de datos: el backend sigue siendo la autoridad; los guards son UX, no seguridad.
- Persistencia del estado de la barra lateral o del destino post-login.
- Refresh proactivo por `exp` del JWT ni refresh en segundo plano antes de un `401`.
- Reintentos automáticos de errores `5xx` (los sigue gobernando TanStack Query).
- Cambios de backend o de esquema.

## Decisions

### 1. Shell único que reemplaza los dos layouts

`PublicLayout` y `PrivateLayout` se reemplazan por un único `AppShellLayout` que envuelve todas las rutas y decide qué navegación mostrar según `isAuthenticated` y los roles. La separación público/privado deja de ser una propiedad del layout y pasa a ser una propiedad de la ruta, resuelta por guards.

- **Por qué**: el catálogo (`/`) es público pero un usuario autenticado debe ver su menú de rol en esa misma página. Con dos layouts habría que duplicar el menú de roles en `PublicLayout` o dejar al usuario autenticado viendo "Iniciar sesión / Crear cuenta". El shell único elimina la duplicación y hace que US-075 se cumpla en toda la aplicación.
- **Alternativa descartada**: mantener dos layouts y volver `PublicLayout` consciente de la sesión. Duplica la matriz de navegación, mantiene dos headers distintos y obliga a elegir un "home privado" artificial para CLIENT, cuyo catálogo es público.
- **Consecuencia de spec**: se modifica el requisito de separación de rutas de `frontend-core`; el resto de sus requisitos (arranque, API, errores, primitivas) no cambia.

### 2. Tabla de rutas y placeholders

Las rutas se declaran explícitamente en `app/router.tsx`. Las páginas de features futuras se representan con `pages/placeholder`, que recibe título y descripción; el change de cada feature reemplaza el elemento de la ruta sin tocar guards ni navegación.

| Ruta | Acceso | Contenido actual | Feature futura |
|------|--------|------------------|----------------|
| `/` | Público | `HomePage` | Catálogo (08) |
| `/login` | Público | `LoginPage` | — |
| `/register` | Público | `RegisterPage` | — |
| `/perfil` | Autenticado | `PerfilPage` | Perfil (05) |
| `/carrito` | `CLIENT`, `ADMIN` | Placeholder | Carrito (10) |
| `/pedidos` | `CLIENT`, `ADMIN` | Placeholder | Mis pedidos (13) |
| `/direcciones` | `CLIENT`, `ADMIN` | Placeholder | Direcciones (09) |
| `/gestion/productos` | `STOCK`, `ADMIN` | Placeholder | Productos (08) |
| `/gestion/categorias` | `STOCK`, `ADMIN` | Placeholder | Categorías (06) |
| `/gestion/ingredientes` | `STOCK`, `ADMIN` | Placeholder | Ingredientes (07) |
| `/gestion/stock` | `STOCK`, `ADMIN` | Placeholder | Stock (08) |
| `/gestion/pedidos` | `PEDIDOS`, `ADMIN` | Placeholder | Panel de pedidos (13) |
| `/admin/usuarios` | `ADMIN` | Placeholder | Usuarios (15) |
| `/admin/metricas` | `ADMIN` | Placeholder | Métricas (16) |
| `/admin/configuracion` | `ADMIN` | Placeholder | Configuración (17) |
| `*` | Público | `NotFoundPage` | — |

- **Por qué `/gestion/*` y no `/admin/*` para STOCK/PEDIDOS**: el prefijo `/admin` describe una capacidad administrativa que STOCK y PEDIDOS no tienen. Separar áreas operativas (`/gestion`) de administración (`/admin`) evita rutas engañosas desde el primer día.
- **Por qué placeholders compartidos**: crear diez slices de página vacías ahora genera archivos que cada feature tendría que reescribir y aumenta el diff de este change sin valor observable. Un placeholder con nombre y descripción cumple US-076 (la ruta existe y está protegida) y deja una sola línea por reemplazar.
- `ADMIN` se incluye explícitamente en los roles de cada ruta de CLIENT/STOCK/PEDIDOS. No hay wildcard implícito: la matriz se puede auditar leyendo una tabla.

### 3. Modelo de navegación como datos compartidos

`shared/config/navigation.ts` define los grupos y opciones (`id`, `label`, `path`, `roles`) y los helpers `homePathForRoles`, `navGroupsForRoles` y `isItemVisible`. `app/router.tsx` toma `path` y `roles` de esas mismas opciones para construir las rutas; `widgets/app-shell` solo renderiza lo que recibe.

- **Por qué en `shared/config`**: `app` puede importar `widgets`, pero un widget no puede importar `app` (dirección FSD). Poner la matriz en `app` obligaría a que el widget reciba toda la configuración por props o a violar la dirección de imports. `shared/config` no tiene dependencias hacia arriba y es el lugar natural para configuración transversal.
- **Por qué datos y no JSX**: la misma opción alimenta menú, ruta y guard. Un cambio de rol se hace en un solo lugar y los tests de la matriz cubren las tres salidas.
- **Grupos**: `Cliente` (Catálogo, Mi Carrito, Mis Pedidos, Mi Perfil, Mis Direcciones), `Gestión` (Productos, Categorías, Ingredientes, Stock, Panel de Pedidos) y `Administración` (Usuarios, Métricas, Configuración). Un grupo sin opciones visibles no se renderiza. Así el menú de ADMIN no es una lista plana de trece ítems.
- **HOME por rol**: `ADMIN` → `/admin/metricas`, `STOCK` → `/gestion/productos`, `PEDIDOS` → `/gestion/pedidos`, `CLIENT` → `/`; con varios roles se recorre esa prioridad y se devuelve el primero presente. Se usa en login, registro, página 403 y marca de la aplicación.

### 4. Guards como rutas pathless

Un único `RequireAuth` pathless envuelve el subárbol privado y renderiza `<Outlet />` o `<Navigate to="/login" state={{ from }} replace />`. Cada ruta de rol envuelve su elemento con `RequireRole roles={...}`; si el usuario está autenticado pero no tiene ninguno, renderiza `ForbiddenPage` en el mismo lugar, sin navegar.

- **Por qué un `RequireAuth` de layout y no un HOC por página**: el HOC `withAuth` de US-076 se descarta porque un HOC no puede ser "pathless" ni conservar el árbol de rutas tipado de React Router 7; el layout pathless protege todo el subárbol con una sola declaración y mantiene el estado de la URL.
- **Por qué 403 en el lugar**: preserva la URL solicitada, deja el shell y el menú disponibles y evita un estado de redirección que pierda el contexto. US-076 acepta 403 o redirección; 403 es más informativo.
- **Reactividad**: `RequireAuth` y `RequireRole` se suscriben a `accessToken`, `user` y `roles` del store; al cambiar la sesión o los roles, React vuelve a renderizar y el guard reevalúa. No hay listeners manuales ni `navigate` en efectos.
- **Destino seguro**: `from` se acepta solo si es un path interno (`/` inicial, sin `//`, distinto de `/login` y `/register`). Si no, se usa el home del rol. Evita open redirects y bucles login→login.
- **Orden**: `RequireRole` asume que `RequireAuth` ya validó la sesión; cuando no hay sesión, `RequireAuth` redirige antes de que `RequireRole` decida. La página 403 no es una ruta pública: se renderiza dentro del guard para no depender de una URL que un usuario pueda compartir.

### 5. Coordinador de refresh con single-flight

`shared/api/session-refresh.ts` exporta una fábrica `createSessionRefreshHandler({ refresh, getSession, updateTokens, expire })` que devuelve el handler de `setUnauthorizedHandler`. Algoritmo:

1. El interceptor del cliente ya descarta `config._retry === true`; el handler nunca ve un tercer intento.
2. Si `config.skipAuthRefresh` es verdadero (login, registro, logout, refresh), el interceptor rechaza el `401` sin llamar al handler.
3. Sin refresh token → `expire()` (logout + `onSessionExpired`) y `false`.
4. Si no hay renovación en curso, se crea una única promesa `pending`: llama `refresh({ refresh_token })`, y en éxito actualiza tokens solo si el refresh token del store sigue siendo el mismo que originó la renovación; luego limpia `pending`.
5. Toda petición concurrente espera la misma `pending`. En éxito devuelve `true` y el cliente reintenta con el token nuevo. En fallo devuelve `false`.
6. Solo el iniciador de la renovación ejecuta `expire()` cuando falla (los waiters no), de modo que la redirección ocurre una vez por ráfaga.

La configuración de exclusión se expresa en la llamada (`api.post('/auth/login', payload, { skipAuthRefresh: true })`) y no por lista de URLs en el interceptor: el contrato queda junto al endpoint que lo necesita y un endpoint nuevo no hereda una excepción accidental.

- **Por qué single-flight con promesa compartida en vez de una cola explícita**: la cola observable que pide US-066 es "varias peticiones esperan y luego se resuelven". Una promesa compartida implementa exactamente eso sin administrar un array de resolvers ni riesgo de fugas. Cada petición conserva su config y su reintento lo hace el interceptor existente.
- **Por qué la comparación del refresh token**: cubre logout o cambio de cuenta durante la renovación. Sin ella, una respuesta tardía podría repoblar tokens de una sesión que el usuario ya cerró (US-066 + seguridad).
- **Por qué `onSessionExpired` hace `window.location.assign('/login')`**: el handler vive fuera del árbol de React y no tiene acceso a `useNavigate`. Un reload en el momento de expirar la sesión es aceptable y además vacía el estado en memoria y la caché de Query, evitando datos del usuario anterior. El costo es perder el estado de la página, que ya es inválido sin sesión.
- **Alternativas descartadas**: refresh proactivo por `exp` (no cubre revocaciones ni relojes desfasados); una cola con array de resolves (más código, mismos escenarios); refresh sin exclusión de login (un `401` de credenciales dispararía una renovación y podría cerrar una sesión válida).

### 6. Seams del cliente HTTP

`createApiClient` incorpora:

- `skipAuthRefresh?: boolean` en la config de Axios: el interceptor rechaza el `401` sin handler ni logout.
- Un notificador de errores finales (`setErrorHandler` global o `onError` por instancia) invocado una sola vez por error definitivo. Los `401` recuperados no notifican; los `401` finales tampoco, porque el flujo de sesión ya actuó. El notificador se registra en `bootstrap.tsx` junto con el handler de refresh, no en un componente, para que el orden de montaje no importe.

`shared/api/error-messages.ts` concentra el mapeo de la spec. `shared/api/error-toast.ts` decide qué mensajes se convierten en toast (`403`, `404`, `429`, `>=500`, red), consulta los toasts actuales del `uiStore` para no duplicar el mismo mensaje y usa `pushToast({ variant: 'error' })`.

- **Por qué no tostar `400`**: un `400` con `errors` ya se muestra campo por campo en los formularios; tostarlo duplicaría el mensaje. Un `400` sin campos sigue siendo responsabilidad del llamador, que puede usar el mapeo.
- **Por qué no tostar `401`**: el login lo muestra inline y el resto lo resuelve el coordinador de refresh. Un toast de "sesión expirada" competiría con la redirección.
- **Alternativa descartada**: tostar desde cada hook de TanStack Query. Repite lógica en cada feature y deja sin aviso cualquier petición hecha fuera de Query.

### 7. Rehidratación de sesión

`app/providers/session-bootstrap.tsx` ejecuta una sola vez al montar la aplicación, y solo si hay sesión persistida, `GET /auth/me`. Con la respuesta llama `authStore.setUser(user)` (acción nueva que solo reemplaza `user`, sin tocar tokens) para actualizar nombre y roles. No bloquea el render: el usuario persistido sigue visible hasta que responde. Un fallo de red se ignora (el notificador global ya muestra el aviso); un `401` lo maneja el coordinador.

- **Por qué una sola vez y no un `useQuery` permanente**: `useLogin` y `useRegister` ya obtienen `/auth/me` al crear la sesión; un query permanente duplicaría esa petición después de cada login y competiría con el refresh. El único caso que falta cubrir es el arranque con sesión persistida.
- **Por qué `setUser` y no `login`**: `login` requiere tokens y semánticamente crea una sesión; `setUser` expresa "los datos del usuario cambiaron" y no roza los tokens. El shape persistido no cambia, así que la versión del storage sigue en 1.
- **Alternativa descartada**: bloquear el shell hasta que `/auth/me` responda. Empeora el arranque, castiga una API lenta y no aporta seguridad (el backend valida cada request).

### 8. Redirecciones y ciclo de sesión

- `useLogin` y `useRegister` ya devuelven el usuario; las páginas leen `location.state.from`, lo validan con `safeRedirectPath` y navegan al destino o a `homePathForRoles(user.roles)`.
- `useLogout` limpia el store en `finally` como hoy y además llama `queryClient.clear()` para descartar datos de servidor del usuario anterior. El shell navega a `/` antes de disparar la mutación: si limpiara la sesión estando en una ruta privada, `RequireAuth` competiría con esa navegación y podría dejar al usuario en `/login`. Con la navegación primero, la ruta ya es pública cuando la sesión se vacía.
- La caché se limpia también después de un login/registro exitoso para no heredar datos de una sesión anónima o de otra cuenta.

### 9. Ubicación FSD

- `shared/config/navigation.ts`: matriz de navegación y home por rol.
- `shared/api/session-refresh.ts`, `error-messages.ts`, `error-toast.ts`: infraestructura HTTP.
- `widgets/app-shell/`: `AppShell`, `SidebarNav`, `UserMenu`, toggle mobile. Recibe items, usuario y `onLogout`; no conoce rutas privadas ni guards.
- `app/layouts/app-shell-layout.tsx`: conecta store, logout, item activo y `<Outlet />` con el widget.
- `app/guards/`, `app/router.tsx`: composición de rutas. `app/navigation.ts` valida el destino interno (`safeRedirectPath`) y compone la redirección post-login.
- `pages/forbidden/`, `pages/placeholder/`: páginas sin lógica de negocio.
- `features/auth/model/*`: redirección post-sesión, rehidratación, logout. `pages/login` y `pages/register` solo componen.

## Risks / Trade-offs

- **Los guards son UX, no seguridad** → el backend sigue devolviendo `401/403`; los guards solo evitan vistas y flashes. Se documenta en la spec y no se usa el rol del JWT como autorización de datos.
- **Roles persistidos desactualizados hasta que responde `/auth/me`** → un usuario podría ver por un instante una opción que perdió. Mitigación: la rehidratación corre al montar y los guards reevalúan; las peticiones reales fallarán con `403` si el backend ya revocó el rol.
- **Reload al expirar la sesión** → se pierde el estado de la página en curso. Es aceptable porque la sesión ya no es válida y evita arrastrar caché de otro usuario; el refresh exitoso nunca recarga.
- **Refresh token en `localStorage`** → expuesto a XSS, igual que en el change 03. No se cambia el contrato de `client-state`; una cookie httpOnly requeriría CORS y otro store.
- **Placeholders visibles** → un usuario puede entrar a una ruta y ver "en construcción". Es preferible a un 404 y deja el menú de US-075 navegable; cada feature lo reemplaza.
- **Una sola renovación por ráfaga depende de la instancia del handler** → si en el futuro se crean varias instancias de `api` con handlers distintos, cada una tendría su propio single-flight. El singleton actual es único; se documenta la invariante.
- **Deduplicación de toasts por mensaje visible** → dos errores distintos con el mismo texto se colapsan mientras el primero siga en pantalla. Se acepta para no inundar la interfaz (el `uiStore` ya limita a tres).
- **La matriz de roles se duplica en el backend** → un endpoint nuevo debe declarar sus roles en `require_role`. El frontend no puede inferirlos; la matriz se revisa contra las specs de cada feature al proponerla.

## Migration Plan

1. No hay migración de datos ni de backend. El shape persistido de `authStore` no cambia (`setUser` no altera `partialize`).
2. Desplegar el frontend completo: el shell, la tabla de rutas y los guards entran juntos; no hay una etapa intermedia con rutas privadas sin guard.
3. Verificar el flujo manual: arranque anónimo → login → home por rol → refresh (esperar 30 min o forzar 401) → expiración del refresh → login; y logout desde el shell.
4. Rollback: restaurar `public-layout.tsx`/`private-layout.tsx` y el router anterior, retirar la instalación de handlers de `bootstrap.tsx` y dejar los placeholders sin uso. Las sesiones persistidas siguen siendo válidas porque el contrato de tokens no cambió.

## Open Questions

Ninguna pendiente que cambie specs, enfoque o tareas.
