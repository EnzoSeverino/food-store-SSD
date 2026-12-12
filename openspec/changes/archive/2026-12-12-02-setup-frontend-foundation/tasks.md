# Tasks

## 1. Scaffold y toolchain

- [x] 1.1 Crear `frontend/index.html` (`lang="es"`, `<div id="root">`), `frontend/src/main.tsx` mínimo, `tsconfig.json` (`strict`, `moduleResolution: "bundler"`, `paths` `@/*` sin `baseUrl`) y `vite.config.ts` (plugin SWC, alias `@`, `server.port: 5173`, `strictPort: true`); verificar que `npm run dev` responde en `http://localhost:5173`, que un segundo `npm run dev` falla por puerto ocupado y que `npm run typecheck` sale 0.
- [x] 1.2 Crear `package.json` con las dependencias y majors del proposal, `engines` copiando el rango de Vitest, `.nvmrc` con `24` y los scripts `dev`, `build`, `preview`, `typecheck`, `test` y `test:watch`; verificar que `npm install` termina sin error y que `npm ls --depth=0` no reporta `UNMET` ni `invalid`.
- [x] 1.3 Crear el árbol FSD de D2 con un `index.ts` por slice, `.gitkeep` en `widgets/`, `features/` y `entities/`, una página mínima en `pages/home` y `shared/lib/cn.ts` (`clsx` + `tailwind-merge`); verificar con tests que `cn('px-2', 'px-4')` deja `px-4`, que `@/pages/home` y `@/shared/lib/cn` resuelven, y que `Select-String -Path src/shared/**/* -Pattern "@/pages|@/features|@/entities|@/widgets"` no devuelve coincidencias.
- [x] 1.4 Configurar Tailwind 4 con `postcss.config.mjs` (`@tailwindcss/postcss`, sin `autoprefixer` ni `postcss-import`), `src/app/styles/index.css` (`@import "tailwindcss"`, `@custom-variant dark`, tokens de marca en `@theme`) importado desde `main.tsx`; verificar que `npm run build` genera `dist/assets/*.css` y que ese CSS no contiene el literal `@import "tailwindcss"`.
- [x] 1.5 Reescribir `frontend/.env.example` con `VITE_API_BASE_URL=http://localhost:8000/api/v1` y `VITE_MERCADOPAGO_PUBLIC_KEY=TEST-xxx`, declarar `ImportMetaEnv` en `src/vite-env.d.ts` y agregar al `README.md` raíz el setup del frontend; verificar que copiar `.env.example` a `.env` y correr `npm run dev` arranca, y que cada comando documentado corre tal cual está escrito.

## 2. Configuración y arranque

- [x] 2.1 Implementar `shared/config/env.ts` con `parseEnv(source)` puro y `loadEnv()`, validando URL absoluta `http`/`https`, recortando barras finales y tratando la clave de MercadoPago como opcional; verificar con tests que una variable ausente produce `{ok:false}` nombrando `VITE_API_BASE_URL`, que una URL relativa falla, que una base con `/` final no genera doble barra y que sin clave de MercadoPago el parseo es exitoso.
- [x] 2.2 Implementar `app/bootstrap.tsx` (decide entre `ConfigError` y la app montada) y dejar `main.tsx` como llamada al bootstrap; verificar con test que, con entorno inválido, se renderiza `ConfigError` con el nombre de la variable y que un spy sobre `createBrowserRouter` no se invoca.
- [x] 2.3 Implementar `app/providers/query-client.ts` con los defaults de D7 y `app/providers/app-providers.tsx` (QueryClient y Router inyectables para tests); verificar con tests que el predicado de `retry` reintenta un 500 hasta dos veces, no reintenta 400/401/404 y que las mutaciones tienen `retry: 0`.
- [x] 2.4 Implementar `app/App.tsx` y un smoke test que monta `AppProviders` con `createMemoryRouter` y verifica que `/` renderiza la página pública sin errores de consola.

## 3. Router y páginas

- [x] 3.1 Implementar `app/router.tsx` exportando `routes` y `createAppRouter()`, con `PublicLayout` (header con marca Food Store), `PrivateLayout` (`<Outlet/>`), las páginas `home`, `login`, `register`, `perfil` y `not-found`; verificar con `createMemoryRouter` que `/`, `/login` y `/register` renderizan con el banner público, `/perfil` renderiza sin banner y `/ruta-inexistente` renderiza la página 404 con el banner.
- [x] 3.2 Verificar la navegación del lado del cliente con un test que hace click en un enlace interno, comprueba que `router.state.location.pathname` cambia y que el índice del historial avanza, y que `router.navigate(-1)` vuelve a la ruta anterior.
- [x] 3.3 Documentar en el `README.md` raíz el mapa de rutas y marcar `/login`, `/register` y `/perfil` como placeholders de `03` y `05`; verificar que el mapa coincide con las rutas declaradas en `app/router.tsx`.

## 4. Cliente HTTP

- [x] 4.1 Implementar `shared/api/problems.ts` (`ProblemDetails`, `FieldError`, `ApiError`, `isApiError`, `toApiError`) con los fallbacks `urn:foodstore:error:network` y `urn:foodstore:error:unexpected`; verificar con tests que un 400 con `errors` conserva las rutas con puntos, que un problem+json sin `errors` produce lista vacía, que un 502 `text/html` conserva `status: 502`, que un fallo de red produce `status: 0` y que los elementos de `errors` sin `field` o `message` se descartan.
- [x] 4.2 Implementar `shared/api/client.ts` con `createApiClient` (baseURL, timeout 15 s, token leído en cada request, seam de 401) y el singleton `api`; verificar con adapter falso que hay header `Authorization` con sesión y no lo hay sin sesión, que `/productos` resuelve a `http://localhost:8000/api/v1/productos`, que un 401 sin handler limpia la sesión y no reintenta, que un handler que devuelve `true` reintenta una vez con el token nuevo y que un segundo 401 se rechaza sin tercer intento.
- [x] 4.3 Publicar `shared/api/index.ts` con `api`, `ApiError`, `toApiError` y `setUnauthorizedHandler`, y documentar en el `README.md` un ejemplo de `api.get<T>('/ruta')` y la forma de `ApiError`; verificar que un consumidor importa solo desde `@/shared/api` y que `npm run typecheck` pasa.

## 5. UI base

- [x] 5.1 Implementar las variantes de `Button` con strings literales en `shared/ui/button`; verificar con tests que cada variante devuelve clases estáticas y que `npm run build` incluye `bg-brand-600` en el CSS generado y no incluye `bg-fuchsia-700`.
- [x] 5.2 Implementar `Button` (variantes, tamaños, `loading` con `aria-busy`, `type="button"` por defecto) e `Input` (`label`, `error`, `hint`, `useId`, `aria-invalid`, `aria-describedby`, `forwardRef`); verificar con `user-event` que Enter y Espacio disparan una sola vez, que `loading` deshabilita, y que un campo con error expone label, `aria-invalid` y la descripción del error.
- [x] 5.3 Implementar `Modal` con portal, foco inicial, ciclo Tab/Shift+Tab, Escape, click en backdrop, bloqueo de scroll y restauración de foco; verificar con `user-event` que el foco entra al abrir, que Tab y Shift+Tab ciclan dentro, que Escape llama `onClose` una vez y que el foco vuelve al disparador, y confirmar el mismo recorrido con teclado en el navegador.
- [x] 5.4 Implementar `Skeleton` (`aria-hidden`), `Toast` (`role="status"`, `aria-live="polite"`, temporizador limpiado al desmontar) y `Toaster` (props `toasts`/`onDismiss`, sin leer stores), y montarlo en `app/providers` conectado a `uiStore`; verificar con fake timers que el toast se anuncia, que `onDismiss` se llama al vencer, que desmontar antes no dispara el timer, que el skeleton no aparece en el árbol de accesibilidad y que un toast empujado al store se renderiza en la app.

## 6. Stores

- [x] 6.1 Implementar `shared/stores/auth-store.ts` (persist `food-store-auth`, `version: 1`, `partialize` sin transitorios, `user` con id, nombre, email y roles, `login`, `logout`, `updateTokens`, `isAuthenticated`, `hasRole`, hooks `useIsAuthenticated` y `useHasRole`); verificar con tests que la sesión se rehidrata desde `localStorage`, que `logout` vacía el estado y la entrada persistida y no toca el carrito, que `updateTokens` conserva el usuario y que `hasRole` acierta con múltiples roles.
- [x] 6.2 Implementar `shared/stores/cart-store.ts` (persist `food-store-cart`, fusión por producto y personalización normalizada, `updateQuantity` ≤ 0 elimina, `totalItems`, `totalPrice` en centavos, `getItem`); verificar con tests que dos altas iguales fusionan cantidades, que distinta nota o exclusiones crean líneas separadas, que `[1,2]` y `[2,1]` fusionan, que tres unidades de 0.10 dan 0.30, que el carrito sobrevive a la recarga y al `logout` de `6.1`.
- [x] 6.3 Implementar `shared/stores/payment-store.ts` (sin persist) y `shared/stores/ui-store.ts` (persist `food-store-ui` solo con `theme`, tope de tres toasts, tema inicial desde `prefers-color-scheme`); verificar con tests que `paymentStore` no escribe ninguna clave en `localStorage`, que tras recargar el checkout vuelve al estado inicial, que el cuarto toast descarta el primero y que sin tema persistido y con el sistema oscuro el tema inicial es oscuro.
- [x] 6.4 Implementar `app/providers/theme-sync.tsx` para alternar `.dark` en `document.documentElement` según `uiStore`; verificar con un test que la clase se agrega y se quita al cambiar el tema y que se reaplica al rehidratar un tema persistido.
- [x] 6.5 Escribir el test de granularidad de D11: un componente suscrito solo a `theme` conserva su contador de renders al agregar un toast; verificar que el test falla si el componente se suscribe al store completo (comprobarlo cambiando temporalmente el selector a `useUiStore()`).

## 7. Integración

- [x] 7.1 Escribir el test de integración del seam 401: con sesión sembrada y adapter que responde 401, una llamada a `api.get('/perfil')` deja el `authStore` vacío, no reintenta y la ruta montada sigue siendo la misma; verificar que el test documenta el límite que `04` cambia al registrar su handler.
- [x] 7.2 Ejecutar `npm run typecheck`, `npm test` y `npm run build`; verificar salida limpia, que `dist/index.html` referencia assets versionados y que `npm run preview` responde 200 en `/` y en `/perfil`.
- [x] 7.3 Levantar `npm run dev` y verificar manualmente en `http://localhost:5173`: `/`, `/login`, `/register`, `/perfil`, `/nada` (404 con header), recarga en `/perfil` sin 404 de Vite, tema oscuro persistido tras recargar, carrito con ítems tras recargar y logout, y pantalla de error al quitar `VITE_API_BASE_URL` del `.env`.

## Verification notes

- 5.3 and 7.3 were closed with automated coverage (focus trap, Escape, focus restore, route rendering, store rehydration and theme sync). The manual browser pass is deferred to \ 4 app-shell-role-navigation\ and \10 cart\: \ 2\ ships no screen that mounts \Modal\ and no UI controls for theme, cart or logout. Decision approved by the user on 2026-12-12.

