# navigation Specification

## Purpose

Define cómo el shell de la aplicación presenta la navegación disponible según la sesión y los roles del usuario, sin exponer opciones fuera de su alcance y manteniendo la orientación dentro de la aplicación.

## Requirements

### Requirement: Shell persistente en todas las rutas

Cada ruta de la aplicación SHALL renderizarse dentro de un shell común que expone el nombre de la aplicación, una cabecera (`banner`) persistente, la navegación correspondiente a la sesión y el contenido de la página, **con excepción de las rutas de autenticación (`/login` y `/register`)**, que se renderizan en un layout limpio dedicado sin barra superior ni barra lateral del shell (manteniendo únicamente el enlace `"Volver al catálogo"`). La navegación SHALL permanecer montada durante la navegación interna dentro del shell.

El shell SHALL adoptar una de dos variantes de layout según los roles de la sesión:
- **Variante `topbar`:** para visitantes anónimos y usuarios cuyo único rol sea `CLIENT`, con barra superior fija de `64px` y contenedor centrado `max-w-7xl`.
- **Variante `sidebar`:** para usuarios que posean alguno de los roles `STOCK`, `PEDIDOS` o `ADMIN`, con barra lateral izquierda fija de `240px` en escritorio (colapsable en móvil) acompañada de una barra superior utilitaria de `64px`.

#### Scenario: Ruta pública

- **WHEN** se visita `/`
- **THEN** la página se renderiza dentro del shell en variante `topbar` y la navegación visible es la anónima

#### Scenario: Rutas de autenticación sin shell

- **WHEN** se visita `/login` o `/register` sin sesión iniciada
- **THEN** la página se renderiza en el layout limpio de autenticación sin `banner` ni sidebar del shell y ofrece un enlace `"Volver al catálogo"` hacia `/`

#### Scenario: Ruta privada CLIENT

- **GIVEN** una sesión activa cuyo único rol es `CLIENT`
- **WHEN** se visita una ruta privada
- **THEN** la página se renderiza dentro del shell en variante `topbar` y la navegación visible corresponde al rol `CLIENT`

#### Scenario: Ruta privada Operaciones o Admin

- **GIVEN** una sesión activa que incluye `STOCK`, `PEDIDOS` o `ADMIN`
- **WHEN** se visita cualquier ruta
- **THEN** la página se renderiza dentro del shell en variante `sidebar` con navegación vertical fija de `240px` en escritorio

#### Scenario: Ruta desconocida

- **WHEN** se visita una ruta inexistente
- **THEN** la página 404 se renderiza dentro del shell conservando la navegación de la sesión actual y su CTA `"Volver al inicio"` dirige al inicio correspondiente a los roles activos

#### Scenario: Navegación interna

- **WHEN** se activa una opción del menú
- **THEN** la URL cambia sin recargar el documento y el shell no se desmonta

### Requirement: Navegación anónima

Sin sesión iniciada, el shell SHALL mostrar únicamente Catálogo, Iniciar sesión y Crear cuenta, y MUST NOT mostrar opciones de rol ni la identidad de un usuario.

#### Scenario: Visitante en el catálogo

- **WHEN** un visitante sin sesión abre `/`
- **THEN** ve las opciones Catálogo, Iniciar sesión y Crear cuenta

#### Scenario: Visitante sin opciones de rol

- **WHEN** un visitante sin sesión observa la navegación
- **THEN** no aparecen Productos, Categorías, Ingredientes, Stock, Panel de Pedidos, Usuarios, Métricas ni Configuración

### Requirement: Navegación autenticada por rol

Con sesión iniciada, el shell SHALL mostrar las opciones de cada rol y la unión de ellas cuando el usuario tenga varios roles. ADMIN SHALL ver todas las opciones del sistema.

#### Scenario: Rol CLIENT

- **GIVEN** un usuario autenticado cuyo único rol es `CLIENT`
- **THEN** la navegación principal muestra Catálogo, Mi Carrito, Mis Pedidos y Mis Direcciones

#### Scenario: Rol STOCK

- **GIVEN** un usuario autenticado cuyo único rol es `STOCK`
- **THEN** la navegación principal muestra Productos, Categorías, Ingredientes y Stock

#### Scenario: Rol PEDIDOS

- **GIVEN** un usuario autenticado cuyo único rol es `PEDIDOS`
- **THEN** la navegación principal muestra Panel de Pedidos

#### Scenario: Rol ADMIN

- **GIVEN** un usuario autenticado cuyo único rol es `ADMIN`
- **THEN** la navegación principal muestra todas las opciones de CLIENT, STOCK y PEDIDOS más Usuarios, Métricas y Configuración

#### Scenario: Roles múltiples

- **GIVEN** un usuario autenticado con roles `CLIENT` y `PEDIDOS`
- **THEN** la navegación principal muestra la unión de las opciones de ambos roles, sin duplicados

### Requirement: Orientación y accesibilidad del menú

La opción que corresponde a la ruta actual SHALL distinguirse visualmente y anunciarse como página actual a tecnologías de asistencia. Todas las opciones SHALL ser operables por teclado y SHALL conservar un indicador de foco visible.

#### Scenario: Ruta activa

- **WHEN** la ruta actual coincide con una opción del menú
- **THEN** esa opción se marca como activa y expone `aria-current="page"`

#### Scenario: Activación por teclado

- **WHEN** una opción del menú tiene el foco y se presiona Enter o Espacio
- **THEN** la navegación ocurre una sola vez y el foco visible se mantiene

### Requirement: Identidad y cierre de sesión en el shell

Con sesión iniciada, el shell SHALL mostrar en el área de usuario el nombre del usuario, un enlace directo `"Mi Perfil"` hacia `/perfil` (disponible de forma uniforme para todos los roles autenticados, incluidos `STOCK` y `PEDIDOS`, sin duplicarlo en la navegación principal) y una acción de cierre de sesión. El cierre de sesión SHALL revocar el refresh token, limpiar la sesión local aunque la revocación falle, descartar los datos de servidor en caché y llevar al catálogo público.

#### Scenario: Identidad visible

- **GIVEN** una sesión activa
- **WHEN** se observa el shell
- **THEN** aparece el nombre del usuario autenticado y el enlace `"Mi Perfil"` hacia `/perfil`

#### Scenario: Acceso a Mi Perfil para roles operativos

- **GIVEN** una sesión activa con rol `STOCK` o `PEDIDOS`
- **WHEN** se observa el shell
- **THEN** el área de usuario ofrece un único enlace `"Mi Perfil"` hacia `/perfil`

#### Scenario: Logout exitoso

- **WHEN** el usuario activa el cierre de sesión
- **THEN** la sesión local queda vacía, la navegación pasa a la anónima y la aplicación queda en `/`

#### Scenario: Logout con fallo de red

- **GIVEN** una sesión activa y una API inalcanzable
- **WHEN** el usuario activa el cierre de sesión
- **THEN** la sesión local queda vacía igualmente y la aplicación queda en `/`

#### Scenario: Datos de otro usuario

- **GIVEN** un usuario que cerró sesión y otro que inicia sesión después
- **WHEN** el segundo usuario navega a una ruta con datos de servidor
- **THEN** no se muestran datos cacheados del usuario anterior

### Requirement: Menú responsive

En una pantalla estrecha, el menú de roles SHALL plegarse detrás de un control operable por teclado que anuncie su estado expandido o contraído. Al elegir una opción, el menú SHALL cerrarse. El estado abierto o cerrado MUST NOT persistirse entre recargas.

#### Scenario: Plegado inicial

- **GIVEN** una pantalla estrecha y una sesión activa
- **WHEN** se carga la aplicación
- **THEN** el menú de roles está contraído y el control informa `aria-expanded="false"`

#### Scenario: Apertura y cierre

- **WHEN** el usuario activa el control del menú
- **THEN** el menú se expande, `aria-expanded` pasa a `true` y un segundo accionamiento lo contrae

#### Scenario: Selección de opción

- **GIVEN** el menú expandido en una pantalla estrecha
- **WHEN** el usuario elige una opción
- **THEN** la navegación ocurre y el menú vuelve a contraerse

#### Scenario: Recarga

- **GIVEN** el menú expandido
- **WHEN** se recarga la aplicación
- **THEN** el menú vuelve a estar contraído

### Requirement: Navegación reactiva a la sesión

El menú SHALL actualizarse sin recargar el documento cuando cambian los roles del usuario o la sesión, incluyendo los roles renovados por la rehidratación de sesión.

#### Scenario: Cambio de sesión

- **WHEN** un visitante inicia sesión
- **THEN** la navegación anónima es reemplazada por la navegación de sus roles sin recargar el documento

#### Scenario: Roles actualizados

- **GIVEN** una sesión activa cuyos roles cambian tras la rehidratación
- **WHEN** el nuevo usuario y sus roles quedan disponibles
- **THEN** el menú refleja las opciones del nuevo conjunto de roles sin recargar el documento
