# Proposal

## Why

El change 03 cerró el ciclo de sesión (login, registro, refresh y `/auth/me`), pero el SPA sigue sin una capa de navegación autenticada: las rutas privadas no están protegidas, el menú no distingue roles, el hook `setUnauthorizedHandler` del cliente HTTP quedó sin cablear y cada pantalla resuelve los errores por su cuenta. Sin esta capa, cada feature de rol tendría que reimplementar el shell, los guards y el refresh, y las historias US-075, US-076, US-066 y US-067 quedarían sin un contrato observable único.

## What Changes

- **Shell de aplicación único** que envuelve todas las rutas y adapta su navegación a la sesión: menú anónimo (Catálogo, Iniciar sesión, Crear cuenta) o menú autenticado por rol, identidad del usuario y acción de logout. Reemplaza los layouts público/privado actuales; la frontera público/privado pasa a los guards de ruta.
- **Navegación por rol** con las opciones exactas de US-075: CLIENT (Catálogo, Mi Carrito, Mis Pedidos, Mi Perfil, Mis Direcciones), STOCK (Productos, Categorías, Ingredientes, Stock), PEDIDOS (Panel de Pedidos) y ADMIN (la unión de todas las opciones más Usuarios, Métricas y Configuración), agrupadas para que el menú de ADMIN siga siendo legible.
- **Rutas de rol con placeholders**: se declaran ahora las rutas destino de cada opción (`/carrito`, `/pedidos`, `/direcciones`, `/gestion/productos`, `/gestion/categorias`, `/gestion/ingredientes`, `/gestion/stock`, `/gestion/pedidos`, `/admin/usuarios`, `/admin/metricas`, `/admin/configuracion`) con una página placeholder compartida; cada change de feature reemplaza el contenido sin volver a tocar la estructura de rutas.
- **Guards de autenticación y de rol**: ruta privada sin sesión redirige a `/login` conservando el destino; usuario autenticado sin el rol requerido ve una página 403 dentro del shell, sin redirigir; las rutas públicas (`/`, `/login`, `/register`, 404) siguen accesibles sin sesión.
- **Refresh automático en 401**: se registra el handler de `setUnauthorizedHandler` con un singleton de refresh en progreso, cola implícita de peticiones concurrentes, reintento único de cada petición original, actualización atómica de tokens y fin de sesión con redirección a `/login` cuando el refresh falla. Login, registro, logout y el propio refresh quedan excluidos para evitar bucles y falsos cierres de sesión.
- **Rehidratación de la sesión** al arrancar con sesión persistida: `GET /auth/me` actualiza usuario y roles en el store; mientras responde se usa el usuario persistido. Un `401` termina la sesión por el flujo de refresh; un fallo de red no la destruye.
- **Mapeo centralizado de errores HTTP** (400, 403, 404, 429, 500, red) a mensajes claros y toasts no bloqueantes, con deduplicación y sin duplicar los errores por campo que ya muestran los formularios.
- **Redirección post-login/post-registro** al destino guardado por el guard o, si no existe, al home del rol (ADMIN → métricas, STOCK → productos, PEDIDOS → panel de pedidos, CLIENT → catálogo).
- **Limpieza de caché de TanStack Query en logout** para que un usuario nuevo no vea datos del anterior.
- Actualización de la spec `frontend-core` en su requisito de separación de rutas, que hoy enumera un árbol privado que este change amplía y un esquema de dos layouts que el shell único reemplaza.

## Capabilities

### New Capabilities

- `navigation`: shell persistente, menú anónimo y menú por rol, agrupación, ruta activa accesible, identidad y logout en el shell, y comportamiento responsive del menú.
- `route-guards`: frontera entre rutas públicas y protegidas, guard de autenticación con retorno al destino, guard de rol con pantalla 403, acceso de ADMIN a toda ruta de gestión y redirección al home del rol.
- `http-client`: renovación transparente de sesión ante 401 (single-flight, cola, reintento único), fin de sesión cuando el refresh falla, exclusiones de endpoints de auth, rehidratación vía `/auth/me` y mapeo de errores HTTP a mensajes y toasts.

### Modified Capabilities

- `frontend-core`: el requisito de separación de rutas públicas y privadas pasa de dos layouts a un shell único con rutas públicas accesibles y un subárbol privado protegido por guards; la página 403 se suma al árbol y la 404 se renderiza dentro del shell.

## Impact

- **Frontend (app)**: `app/router.tsx`, `app/navigation.ts`, `app/guards/`, `app/layouts/app-shell-layout.tsx` (reemplaza `public-layout.tsx` y `private-layout.tsx`), `app/providers/session-bootstrap.tsx`, `app/bootstrap.tsx`, `app/AppProviders`.
- **Frontend (widgets/pages)**: `widgets/app-shell/` (shell, menú, toggle responsive), `pages/forbidden/`, `pages/placeholder/`.
- **Frontend (shared)**: `shared/api/client.ts` (seam de errores y opt-out de refresh), `shared/api/session-refresh.ts`, `shared/api/error-messages.ts`/`error-toast.ts`, `shared/api/auth.ts` (config de exclusión), `shared/stores/auth-store.ts` (`setUser`), `shared/api/index.ts`.
- **Frontend (features)**: `features/auth/model/use-login.ts`, `use-register.ts`, `use-logout.ts` y las páginas de login/registro para la redirección post-sesión y la limpieza de caché.
- **Tests**: router, navegación, shell, guards, 403, refresh concurrente y exclusiones, rehidratación, mapeo de errores/toasts y redirecciones; se actualizan `router.test.tsx`, `navigation.test.tsx` y `unauthorized-seam.test.tsx`, que hoy documentan el comportamiento previo.
- **Documentación**: tabla de rutas y sección del cliente HTTP del `README.md`.
- **Backend y datos**: sin cambios. No hay endpoints, migraciones ni dependencias nuevas: se reutilizan `/auth/refresh`, `/auth/me` y `/auth/logout` del change 03.
- **Fuera de alcance**: contenido real de cada página de rol (lo aporta cada feature), asignación de roles (`15`), flujo de perfil (`05`) y persistencia del estado de la barra lateral (sigue solo en memoria).
