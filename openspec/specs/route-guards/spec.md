# route-guards Specification

## Purpose

Define qué rutas puede ver un visitante y cuáles exigen sesión o un rol determinado, y cómo se comporta la aplicación cuando falta cualquiera de los dos.

## Requirements

### Requirement: Rutas públicas accesibles sin sesión

Las rutas `/`, `/login`, `/register` y la página 404 SHALL renderizarse sin sesión iniciada. Ninguna de ellas MUST exigir autenticación ni rol.

#### Scenario: Catálogo anónimo

- **WHEN** un visitante sin sesión abre `/`
- **THEN** la página se renderiza y no se redirige al login

#### Scenario: Login y registro anónimos

- **WHEN** un visitante sin sesión abre `/login` o `/register`
- **THEN** la página correspondiente se renderiza y no se redirige

#### Scenario: Usuario autenticado redirigido desde login o registro

- **GIVEN** un usuario ya autenticado
- **WHEN** navega manualmente a `/login` o `/register`
- **THEN** es redirigido automáticamente al home correspondiente a sus roles (o al destino interno válido en `location.state.from`) sin mostrar los formularios de autenticación

#### Scenario: Ruta inexistente anónima

- **WHEN** un visitante sin sesión abre una ruta inexistente
- **THEN** se renderiza la página 404 y no se redirige al login

### Requirement: Redirección de rutas privadas sin sesión

Toda ruta privada SHALL exigir una sesión activa. Sin sesión, el acceso MUST redirigir a `/login` conservando la ruta solicitada como destino interno y MUST NOT renderizar el contenido privado.

#### Scenario: Acceso directo sin sesión

- **WHEN** un visitante sin sesión abre `/perfil`
- **THEN** es redirigido a `/login` y el contenido de perfil no se renderiza

#### Scenario: Destino conservado

- **GIVEN** un visitante redirigido desde `/carrito` al login
- **WHEN** inicia sesión con un rol que puede acceder a `/carrito`
- **THEN** la aplicación lo lleva a `/carrito` y no al home del rol

#### Scenario: Destino inválido

- **GIVEN** un destino guardado que no es una ruta interna de la aplicación
- **WHEN** el usuario inicia sesión
- **THEN** se ignora ese destino y se aplica el home del rol

### Requirement: Acceso denegado por rol

Cuando la sesión es válida pero el usuario no posee ninguno de los roles exigidos por la ruta, la aplicación SHALL mostrar una página 403 dentro del shell, MUST conservar la URL solicitada y MUST NOT mostrar el contenido protegido. La página 403 SHALL ofrecer una vía de retorno al home del rol.

#### Scenario: Rol insuficiente

- **GIVEN** un usuario autenticado con rol `CLIENT`
- **WHEN** abre `/admin/usuarios`
- **THEN** ve la página 403 dentro del shell y la URL sigue siendo `/admin/usuarios`

#### Scenario: Contenido nunca visible

- **GIVEN** un usuario sin el rol requerido
- **WHEN** intenta abrir una ruta de gestión
- **THEN** el contenido de la ruta no se monta en ningún momento

#### Scenario: Retorno al home

- **WHEN** el usuario activa la vía de retorno de la página 403
- **THEN** la aplicación lo lleva al home de su rol

### Requirement: Acceso de ADMIN a las rutas de gestión

Un usuario con rol `ADMIN` SHALL acceder a todas las rutas protegidas por rol, incluidas las de CLIENT, STOCK y PEDIDOS, sin exigir otro rol adicional.

#### Scenario: ADMIN en gestión de stock

- **GIVEN** un usuario autenticado con rol `ADMIN`
- **WHEN** abre `/gestion/productos` o `/gestion/stock`
- **THEN** el contenido se renderiza sin página 403

#### Scenario: ADMIN en rutas de cliente

- **GIVEN** un usuario autenticado con rol `ADMIN`
- **WHEN** abre `/perfil`, `/carrito` o `/pedidos`
- **THEN** el contenido se renderiza sin página 403

#### Scenario: ADMIN en administración

- **GIVEN** un usuario autenticado con rol `ADMIN`
- **WHEN** abre `/admin/usuarios`, `/admin/metricas` o `/admin/configuracion`
- **THEN** el contenido se renderiza sin página 403

### Requirement: Home por rol

Cada rol SHALL tener un destino inicial: `ADMIN` → `/admin/metricas`, `STOCK` → `/gestion/productos`, `PEDIDOS` → `/gestion/pedidos` y `CLIENT` → `/`. Con varios roles se SHALL aplicar el de mayor prioridad en ese mismo orden.

#### Scenario: Cliente sin destino previo

- **GIVEN** un usuario `CLIENT` que inicia sesión sin destino guardado
- **THEN** la aplicación queda en `/`

#### Scenario: Stock sin destino previo

- **GIVEN** un usuario `STOCK` que inicia sesión sin destino guardado
- **THEN** la aplicación queda en `/gestion/productos`

#### Scenario: Varios roles

- **GIVEN** un usuario con roles `CLIENT` y `PEDIDOS` que inicia sesión sin destino guardado
- **THEN** la aplicación queda en `/gestion/pedidos`

### Requirement: Guards reactivos a la sesión y los roles

Los guards SHALL reevaluarse cuando cambian la sesión o los roles del usuario. Un usuario que pierde el rol exigido por la ruta actual SHALL ver la página 403 sin recargar el documento; un usuario que cierra sesión SHALL ser redirigido al login si permanece en una ruta privada.

#### Scenario: Rol revocado

- **GIVEN** un usuario en `/admin/metricas`
- **WHEN** sus roles se actualizan sin el rol `ADMIN`
- **THEN** la página 403 reemplaza el contenido sin recargar el documento

#### Scenario: Sesión cerrada en ruta privada

- **GIVEN** un usuario en `/perfil`
- **WHEN** la sesión queda vacía
- **THEN** la aplicación redirige a `/login`

#### Scenario: Rol otorgado

- **GIVEN** un usuario en la página 403 de `/admin/metricas`
- **WHEN** sus roles se actualizan e incluyen `ADMIN`
- **THEN** el contenido protegido se renderiza sin recargar el documento
