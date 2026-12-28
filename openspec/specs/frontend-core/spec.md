# Frontend Core Specification

## Purpose

Define el runtime del SPA: cómo arranca con configuración validada, cómo resuelve sus rutas públicas y privadas, cómo habla con la API versionada y qué primitivas de interfaz ofrece al resto de la aplicación.

## Requirements

### Requirement: Arranque de desarrollo y build de producción

El proyecto SHALL arrancar un servidor de desarrollo en el puerto 5173 y SHALL producir un build estático en `dist/` desde los mismos fuentes, sin pasos de configuración adicionales.

#### Scenario: Servidor de desarrollo

- **WHEN** se ejecuta `npm run dev`
- **THEN** el servidor escucha en `http://localhost:5173` y responde el documento raíz de la aplicación

#### Scenario: Puerto ocupado

- **WHEN** el puerto 5173 ya está en uso
- **THEN** el comando falla con un error explícito y no arranca en otro puerto

#### Scenario: Build de producción

- **WHEN** se ejecuta `npm run build`
- **THEN** termina con código 0 y genera `dist/index.html` con assets versionados

#### Scenario: Tipado estricto

- **WHEN** se ejecuta la verificación de tipos
- **THEN** no reporta errores con `strict` activo, sin `any` implícitos ni accesos a `null` sin comprobar

### Requirement: Configuración de entorno validada

La aplicación SHALL leer `VITE_API_BASE_URL` al arrancar y SHALL mostrar una pantalla de error que nombra la variable faltante o inválida, sin montar el router. `VITE_MERCADOPAGO_PUBLIC_KEY` SHALL ser opcional.

#### Scenario: Variable requerida ausente

- **WHEN** `VITE_API_BASE_URL` no está definida
- **THEN** se renderiza una pantalla de error que nombra `VITE_API_BASE_URL` y el router no se monta

#### Scenario: URL inválida

- **WHEN** `VITE_API_BASE_URL` no es una URL absoluta con protocolo `http` o `https`
- **THEN** se renderiza la pantalla de error y la aplicación no intenta ninguna petición

#### Scenario: Barra final

- **GIVEN** `VITE_API_BASE_URL` termina en `/`
- **WHEN** la aplicación construye una petición
- **THEN** la URL resultante contiene una sola barra entre el prefijo y la ruta

#### Scenario: Variable opcional ausente

- **WHEN** `VITE_MERCADOPAGO_PUBLIC_KEY` no está definida
- **THEN** la aplicación arranca normalmente

### Requirement: Base de API versionada

Toda petición SHALL resolverse contra `VITE_API_BASE_URL`, que ya incluye el prefijo `/api/v1`, sin duplicar el prefijo ni producir dobles barras.

#### Scenario: Ruta relativa

- **GIVEN** `VITE_API_BASE_URL=http://localhost:8000/api/v1`
- **WHEN** se solicita `/productos`
- **THEN** la petición se envía a `http://localhost:8000/api/v1/productos`

#### Scenario: Ruta sin barra inicial

- **WHEN** se solicita `productos`
- **THEN** la petición se resuelve a la misma URL que con `/productos`

### Requirement: Propagación del access token

Cada petición SHALL incluir `Authorization: Bearer <accessToken>` cuando la sesión tenga token y MUST NOT incluir el header cuando no lo tenga.

#### Scenario: Sesión activa

- **GIVEN** la sesión tiene un access token
- **WHEN** se envía una petición
- **THEN** el request contiene `Authorization: Bearer <accessToken>`

#### Scenario: Sesión vacía

- **GIVEN** la sesión no tiene access token
- **WHEN** se envía una petición
- **THEN** el request no contiene el header `Authorization`

#### Scenario: Cierre de sesión

- **GIVEN** una sesión activa
- **WHEN** se cierra la sesión y se envía una petición
- **THEN** el request no contiene el header `Authorization`

### Requirement: Normalización de errores HTTP

Las respuestas no exitosas SHALL rechazarse con un error tipado que conserve `type`, `title`, `status`, `detail`, `instance` y `errors[{field, message}]` cuando el cuerpo sea `application/problem+json`. Cuerpos no conformes y fallos de red SHALL producir el mismo tipo de error, con `type` sintético y el status disponible.

#### Scenario: Error de validación

- **WHEN** la API responde 400 con `errors: [{field: "body.items.0.nombre", message: "..."}]`
- **THEN** el error expuesto conserva `status: 400`, el `type` del cuerpo y la ruta con puntos en `field`

#### Scenario: Problem Details sin errores por campo

- **WHEN** la API responde 500 con `application/problem+json` y sin miembro `errors`
- **THEN** el error expuesto tiene `errors` como lista vacía

#### Scenario: Respuesta no conforme

- **WHEN** un proxy responde 502 con `text/html`
- **THEN** el error expuesto tiene `status: 502` y un `type` sintético de error inesperado

#### Scenario: Fallo de red

- **WHEN** la petición no obtiene respuesta
- **THEN** el error expuesto tiene `status: 0` y un `type` sintético de error de red

#### Scenario: Errores por campo malformados

- **WHEN** el miembro `errors` contiene elementos sin `field` o sin `message`
- **THEN** esos elementos se descartan y el resto se conserva

### Requirement: Reacción a respuestas 401

Una respuesta 401 SHALL cerrar la sesión local y SHALL NOT reintentar la petición por defecto. Si la aplicación registró un manejador de no autorizado, el cliente SHALL delegar en él y reintentar una sola vez cuando el manejador indique que la sesión se recuperó.

#### Scenario: Sin manejador registrado

- **WHEN** una petición recibe 401 y no hay manejador registrado
- **THEN** la sesión local queda vacía, la petición se rechaza y no se reintenta

#### Scenario: Sesión recuperada

- **GIVEN** un manejador registrado que renueva la sesión y devuelve `true`
- **WHEN** una petición recibe 401
- **THEN** la petición se reintenta exactamente una vez con el token renovado

#### Scenario: Reintento fallido

- **GIVEN** una petición que ya fue reintentada tras un 401
- **WHEN** el reintento vuelve a recibir 401
- **THEN** la petición se rechaza sin un tercer intento

### Requirement: Separación de rutas públicas y privadas

El router SHALL declarar un shell único para todas las rutas y un subárbol privado protegido por sesión. Las rutas públicas (`/`, `/login`, `/register` y la página 404) SHALL ser accesibles sin sesión; las rutas privadas SHALL exigir sesión y, cuando declaren roles, SHALL mostrar la página 403 si el usuario no posee ninguno. Una ruta desconocida SHALL renderizar la página 404 dentro del shell.

#### Scenario: Ruta pública

- **WHEN** se visita `/` o `/login`
- **THEN** la página se renderiza dentro del shell con la navegación anónima

#### Scenario: Ruta privada

- **GIVEN** una sesión activa
- **WHEN** se visita `/perfil`
- **THEN** la página se renderiza dentro del shell con la navegación de los roles del usuario

#### Scenario: Ruta privada sin sesión

- **WHEN** se visita `/perfil` sin sesión
- **THEN** se redirige a `/login` y no se renderiza el contenido privado

#### Scenario: Ruta de rol denegada

- **GIVEN** una sesión activa sin el rol exigido por la ruta
- **WHEN** se visita una ruta de gestión
- **THEN** se renderiza la página 403 dentro del shell

#### Scenario: Ruta desconocida

- **WHEN** se visita `/ruta-inexistente`
- **THEN** se renderiza la página 404 dentro del shell

### Requirement: Navegación del lado del cliente

La navegación entre rutas SHALL ocurrir sin recargar el documento y SHALL respetar el historial del navegador.

#### Scenario: Navegación interna

- **WHEN** se activa un enlace interno
- **THEN** la URL cambia y el documento no se recarga

#### Scenario: Historial

- **GIVEN** dos rutas visitadas en orden
- **WHEN** se usa el botón "atrás" del navegador
- **THEN** se vuelve a la ruta anterior sin recargar el documento

### Requirement: Primitivas de UI accesibles

Las primitivas `Button`, `Input`, `Select`, `Textarea`, `Checkbox`, `Badge`, `Alert`, `Card`, `PageContainer`, `Table`, `Pagination`, `EmptyState`, `Modal`, `Drawer`, `ConfirmDialog`, `Skeleton` y `Toast` SHALL ser operables por teclado, anunciar su estado a tecnologías de asistencia y no depender del mouse.

#### Scenario: Botón por teclado

- **WHEN** un botón tiene el foco y se presiona Enter o Espacio
- **THEN** su acción se ejecuta una sola vez y el foco permanece visible

#### Scenario: Campo con error

- **WHEN** un campo de formulario (`Input`, `Select`, `Textarea` o `Checkbox`) tiene un error asociado
- **THEN** el control expone el error mediante `aria-describedby`, marca `aria-invalid` y el mensaje se anuncia con `role="alert"` manteniendo su etiqueta accesible

#### Scenario: Modal y Drawer

- **WHEN** un `Modal` o `Drawer` se abre
- **THEN** el foco entra en el diálogo, el scroll del documento queda bloqueado, Tab y Shift+Tab ciclan dentro, Escape lo cierra y el foco vuelve al elemento que lo abrió

#### Scenario: Aviso no bloqueante

- **WHEN** se muestra un toast
- **THEN** se anuncia con `role="status"` y `aria-live="polite"` (o `role="alert"` y `aria-live="assertive"` cuando la variante es `error`) sin mover el foco del elemento activo, y el auto-cierre se pausa mientras recibe hover o foco

#### Scenario: Tabla accesible

- **WHEN** se renderizan encabezados de columna con `TableHeaderCell`
- **THEN** exponen `scope="col"` por defecto dentro de un contenedor desplazable horizontalmente

#### Scenario: Esqueleto de carga

- **WHEN** se muestra un skeleton
- **THEN** no se anuncia como contenido a tecnologías de asistencia
