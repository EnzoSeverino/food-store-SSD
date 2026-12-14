# Tasks

## 1. Matriz de navegación y shell de aplicación

- [x] 1.1 Crear `shared/config/navigation.ts` con los tipos `NavItem`/`NavGroup`, los grupos Cliente, Gestión y Administración, las rutas y roles de la tabla del design, `homePathForRoles`, `navGroupsForRoles` e `isItemVisible`; verificar con tests unitarios que CLIENT, STOCK, PEDIDOS y ADMIN reciben exactamente sus opciones, que un usuario multirol recibe la unión sin duplicados y que el home respeta la prioridad ADMIN > STOCK > PEDIDOS > CLIENT.
- [x] 1.2 Crear `pages/forbidden/ui/ForbiddenPage.tsx` con encabezado "Acceso denegado", mensaje de permisos y enlace al home del rol; crear `pages/placeholder/ui/PlaceholderPage.tsx` que reciba `title` y `description` y anuncie que la sección llega con su feature; verificar con tests de componente que la 403 ofrece el retorno correcto y el placeholder expone su título como encabezado.
- [x] 1.3 Crear `widgets/app-shell/` con `AppShell`, la navegación agrupada, el ítem activo (`aria-current="page"`), la identidad del usuario, la acción de logout y el toggle responsive conectado a `sidebarOpen`/`toggleSidebar` del `uiStore`; verificar con tests que el menú anónimo y cada menú de rol se renderizan, que la opción activa se anuncia, que `aria-expanded` alterna, que el menú se cierra al elegir una opción y que no se persiste en `localStorage`.
- [x] 1.4 Reemplazar `app/layouts/public-layout.tsx` y `private-layout.tsx` por `app/layouts/app-shell-layout.tsx`, que conecta `useAuthStore`, `useLogout`, los items filtrados por rol y `<Outlet />` con `AppShell`; verificar con tests que una ruta pública sin sesión muestra el menú anónimo, una ruta con sesión muestra el menú de rol y que el shell no se desmonta al navegar entre rutas internas.

## 2. Rutas, guards y redirecciones

- [x] 2.1 Crear `app/guards/require-auth.tsx` y `app/guards/require-role.tsx` (pathless, con `<Outlet />` y render de 403 en el lugar), y `app/navigation.ts` con `safeRedirectPath`; verificar con tests que sin sesión se redirige a `/login` con el destino, que el rol insuficiente muestra la 403 conservando la URL, que un destino `//externo` se descarta y que retirar u otorgar roles en el store reevalúa el guard sin recargar.
- [x] 2.2 Reescribir `app/router.tsx` con el shell raíz, el subárbol `RequireAuth`, cada ruta de rol envuelta por `RequireRole` con la matriz de `shared/config/navigation.ts`, los placeholders y la 404 dentro del shell; verificar con la suite de router actualizada que las rutas públicas no exigen sesión, que cada ruta privada tiene el guard declarado y que un rol sin acceso recibe 403.
- [x] 2.3 Actualizar `app/router.test.tsx` y `app/navigation.test.tsx` al nuevo árbol (sin dos layouts, con shell y guards), incluyendo la 404 dentro del shell y la navegación interna desde el menú; verificar que `npm test` pasa esos archivos y que ya no quedan aserciones del router anterior.
- [x] 2.4 Conectar la redirección post-sesión en `pages/login` y `pages/register`: usar `location.state.from` validado o `homePathForRoles(user.roles)`, y actualizar `use-login`/`use-register` para exponer el usuario hidratado; verificar con tests que el destino guardado gana, que un destino inválido cae al home del rol, que CLIENT va a `/` y ADMIN a `/admin/metricas`, y que los tests existentes de ambas páginas siguen pasando.
- [x] 2.5 Actualizar la tabla de rutas del `README.md` con el shell, las rutas por rol y los placeholders, y verificar que la tabla coincide con `app/router.tsx` y con `shared/config/navigation.ts`.

## 3. Renovación automática de sesión

- [x] 3.1 Agregar `skipAuthRefresh?: boolean` a la config reintentable del cliente y aplicarlo en `shared/api/auth.ts` a login, registro, logout y refresh; verificar con tests del cliente que un `401` con esa marca se rechaza sin ejecutar el handler, sin limpiar la sesión y sin redirigir.
- [x] 3.2 Implementar `shared/api/session-refresh.ts` con la fábrica del design: una sola renovación en curso, espera compartida para peticiones concurrentes, actualización de tokens solo si el refresh token no cambió, `expire` una sola vez por ráfaga y rechazo sin tercer intento; verificar con tests de promesas diferidas que tres `401` producen un solo refresh, que las tres peticiones se reintentan, que el fallo compartido expira una vez, que logout o cambio de cuenta durante la renovación descartan los tokens y que sin refresh token no se emite la petición.
- [x] 3.3 Crear la instalación de handlers (`app/session.ts` o equivalente) que registra el coordinador en `setUnauthorizedHandler` con `refresh`, `updateTokens`, `logout` y `window.location.assign('/login')`, e invocarla desde `app/bootstrap.tsx` antes de montar el router; verificar con tests que el handler instalado reintenta una petición y que el fallo de refresh limpia la sesión e invoca una sola vez la redirección.
- [x] 3.4 Actualizar `app/unauthorized-seam.test.tsx`, que hoy describe el comportamiento previo del 401, para cubrir el handler instalado (reintento con token nuevo y expiración con redirección) sin perder el caso del cliente sin handler; verificar con `npm test -- unauthorized-seam`.
- [x] 3.5 Actualizar la sección "Frontend HTTP client" del `README.md` con el flujo de refresh, las exclusiones y la expiración de sesión; verificar que lo documentado coincide con los escenarios de `http-client`.

## 4. Rehidratación, errores y avisos

- [x] 4.1 Agregar `setUser` a `shared/stores/auth-store.ts` (solo reemplaza `user`, conserva tokens y no cambia `partialize`); verificar con tests que los tokens no cambian, que el usuario persistido se actualiza y que la versión del storage sigue siendo 1.
- [x] 4.2 Crear `app/providers/session-bootstrap.tsx` e incluirlo en `AppProviders`: con sesión persistida consulta `GET /auth/me` una sola vez, actualiza usuario y roles con `setUser` y no bloquea el render; verificar con tests que actualiza roles, que sin sesión no emite la petición, que un fallo de red conserva la sesión y que un `401` deja actuar al coordinador.
- [x] 4.3 Crear `shared/api/error-messages.ts` con el mapeo exacto de la spec (400 por campo, 403, 404, 429, 5xx, red y desconocido); verificar con tests unitarios cada código, el caso de `400` con `errors` y el cuerpo no conforme.
- [x] 4.4 Crear `shared/api/error-toast.ts` y el seam `setErrorHandler`/`onError` del cliente: notificar una sola vez el error final, tostar solo 403/404/429/5xx/red, no tostar 400/401, no duplicar un mensaje ya visible y no notificar un 401 recuperado; verificar con tests de cliente y de toasts, e instalar el notificador junto al handler de sesión.
- [x] 4.5 Limpiar la caché de TanStack Query en logout y tras login/registro exitosos (`queryClient.clear()`), asegurar que `useLogout` sigue limpiando el store en `finally` y que el shell navega a `/` antes de vaciar la sesión para no competir con `RequireAuth`; verificar con tests que una caché poblada queda vacía al cerrar sesión, que otra cuenta no hereda datos de la anterior y que el logout desde una ruta privada termina en `/` sin pasar por `/login`.
- [x] 4.6 Documentar en el `README.md` el mapeo de errores y los avisos no bloqueantes; verificar que los mensajes documentados coinciden con `error-messages.ts` y con los escenarios de `http-client`.

## 5. Verificación de integración

- [x] 5.1 Ejecutar `npm run typecheck`, `npm test` y `npm run build` en `frontend/` y confirmar que no hay errores de tipos, tests en rojo ni regresiones en los changes 02 y 03.
- [x] 5.2 Ejecutar un smoke manual contra la API real: arranque anónimo → login por cada rol → menú esperado → acceso directo a una ruta privada sin sesión → acceso a una ruta de rol sin permiso (403) → logout; registrar los resultados y verificar que la navegación coincide con US-075 y US-076.
- [x] 5.3 Verificar el flujo de expiración: forzar un `401` con la API (access token vencido o revocado), comprobar que una única renovación reintenta la petición y que, al invalidar también el refresh, la sesión se limpia y se llega a `/login` una sola vez.

## Workflow follow-up

- Archivar el change cuando la revisión de los artefactos y la implementación estén aprobadas.
- Sincronizar las specs `navigation`, `route-guards` y `http-client` y el requisito modificado de `frontend-core` a `openspec/specs/` durante el archive.
