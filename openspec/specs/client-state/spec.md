# Client State Specification

## Purpose

Define el estado que el cliente conserva entre recargas (sesión, carrito y preferencia de tema) y el que debe vivir solo en memoria (checkout y avisos), con acciones, derivaciones y límites deterministas.

## Requirements

### Requirement: Sesión en memoria y purga de almacenamiento legacy

El estado de sesión (`accessToken`, `user` con id, nombre, email y roles, `isHydrating`, `isLoading` y `sessionGeneration`) SHALL residir exclusivamente en memoria del navegador y MUST NOT persistirse en `localStorage` ni `sessionStorage`. El `refresh_token` MUST NOT exponerse ni almacenarse en estado JavaScript: viaja exclusivamente mediante cookie `HttpOnly`. Al arrancar o cerrar sesión, cualquier entrada legacy `localStorage["food-store-auth"]` SHALL eliminarse.

#### Scenario: Sin tokens en localStorage
- **GIVEN** una sesión iniciada
- **WHEN** se inspecciona `localStorage`
- **THEN** no existe `accessToken`, `refreshToken` ni datos de usuario bajo `food-store-auth`

#### Scenario: Purga de entrada legacy
- **GIVEN** una clave legacy `food-store-auth` presente en `localStorage`
- **WHEN** arranca la aplicación o se ejecuta `logout`
- **THEN** la clave `food-store-auth` es eliminada

#### Scenario: Estado transitorio de hidratación
- **GIVEN** un arranque de la aplicación sin `accessToken` en memoria
- **WHEN** `SessionBootstrap` está ejecutando la rehidratación silenciosa por cookie
- **THEN** `isHydrating` es verdadero hasta que finaliza la comprobación

### Requirement: Derivaciones de la sesión

`isAuthenticated` SHALL ser verdadero solo si hay access token y usuario. `hasRole` SHALL comprobar el rol contra la lista de roles del usuario. Ambas derivaciones SHALL reflejarse en los componentes suscritos.

#### Scenario: Sesión completa

- **GIVEN** access token y usuario presentes
- **THEN** `isAuthenticated` es verdadero

#### Scenario: Sesión incompleta

- **GIVEN** usuario presente y access token ausente
- **THEN** `isAuthenticated` es falso

#### Scenario: Rol múltiple

- **GIVEN** un usuario con roles `CLIENT` y `PEDIDOS`
- **WHEN** se consulta `hasRole('PEDIDOS')`
- **THEN** devuelve verdadero y `hasRole('ADMIN')` devuelve falso

#### Scenario: Cambio de roles

- **WHEN** cambian los roles del usuario en el store
- **THEN** un componente suscrito a `hasRole` vuelve a renderizar con el nuevo resultado

### Requirement: Ciclo de vida y limpieza centralizada de la sesión

`login` SHALL guardar `accessToken` y usuario en memoria e incrementar `sessionGeneration`. `hydrateSession` SHALL restaurar `accessToken` y usuario sin incrementar `sessionGeneration`. `updateTokens` SHALL reemplazar el `accessToken` sin modificar el usuario ni `sessionGeneration`. `clearSessionState` SHALL usarse en login, registro, logout y expiración para limpiar la caché de consultas, el `pedidoId` de confirmación de checkout en `sessionStorage` y cerrar los paneles/drawers de UI, preservando `food-store-cart`. El `pedidoId` de confirmación de checkout SHALL almacenarse junto con el `userId` propietario y descartarse si no coincide con el usuario activo.

#### Scenario: Login
- **WHEN** se invoca `login` con `accessToken` y usuario
- **THEN** el estado en memoria refleja la nueva sesión con `sessionGeneration` incrementado y `localStorage` no contiene tokens

#### Scenario: Renovación de access token
- **WHEN** se invoca `updateTokens` con un `accessToken` nuevo
- **THEN** el token cambia y el usuario y `sessionGeneration` se conservan

#### Scenario: Logout y limpieza centralizada
- **GIVEN** una sesión activa, caché de consultas poblada, `pedidoId` de confirmación guardado y `cartDrawerOpen` abierto junto con un carrito con ítems
- **WHEN** se cierra la sesión o expira
- **THEN** la sesión, la caché, la confirmación de checkout y el estado de drawers quedan limpios, mientras `food-store-cart` conserva sus ítems

#### Scenario: Confirmación de checkout aislada por usuario
- **GIVEN** un `pedidoId` de confirmación guardado por el usuario A en `sessionStorage`
- **WHEN** el usuario B lee la confirmación de checkout en la misma pestaña
- **THEN** el valor se descarta y no se solicita ni muestra el pedido del usuario A

### Requirement: Carrito persistido

Los ítems del carrito SHALL persistir en `localStorage` bajo la clave `food-store-cart` y SHALL sobrevivir a la recarga, al cierre del navegador y al ciclo logout/login.

#### Scenario: Recarga

- **GIVEN** un carrito con ítems
- **WHEN** se recarga la aplicación
- **THEN** los ítems y sus cantidades se conservan

#### Scenario: Cierre del navegador

- **GIVEN** un carrito con ítems
- **WHEN** se cierra el navegador y se vuelve a abrir la aplicación
- **THEN** los ítems siguen presentes

#### Scenario: Logout no vacía el carrito

- **GIVEN** un carrito con ítems y una sesión activa
- **WHEN** se cierra la sesión
- **THEN** el carrito conserva sus ítems

### Requirement: Operaciones del carrito

`addItem` SHALL fusionar líneas del mismo producto con la misma personalización sumando cantidades. `updateQuantity` con cantidad menor o igual a cero SHALL eliminar la línea. `removeItem` SHALL eliminar la línea indicada y `clearCart` SHALL vaciar el carrito.

#### Scenario: Fusión de líneas

- **GIVEN** un carrito vacío
- **WHEN** se agrega el mismo producto con la misma personalización dos veces
- **THEN** existe una sola línea con la cantidad sumada

#### Scenario: Personalización distinta

- **WHEN** se agrega el mismo producto con una nota diferente
- **THEN** existen dos líneas separadas

#### Scenario: Cantidad cero

- **GIVEN** una línea con cantidad 2
- **WHEN** se actualiza su cantidad a 0
- **THEN** la línea desaparece del carrito y del storage

#### Scenario: Vaciar

- **WHEN** se invoca `clearCart`
- **THEN** el carrito queda sin líneas y el storage refleja el carrito vacío

### Requirement: Identidad de personalización

La personalización de una línea SHALL conservar exclusiones y nota. La identidad usada para fusionar SHALL ignorar el orden de las exclusiones.

#### Scenario: Exclusiones en distinto orden

- **WHEN** se agrega el mismo producto con exclusiones `[1, 2]` y luego con `[2, 1]`
- **THEN** ambas operaciones caen en la misma línea

#### Scenario: Nota distinta

- **WHEN** se agrega el mismo producto con la misma exclusión pero distinta nota
- **THEN** se crean dos líneas

### Requirement: Totales del carrito

`totalItems` SHALL sumar las cantidades. `totalPrice` SHALL calcular la suma de precio unitario por cantidad en centavos enteros y exponer el resultado con dos decimales, sin arrastrar error de coma flotante.

#### Scenario: Suma de cantidades

- **GIVEN** líneas con cantidades 2 y 3
- **THEN** `totalItems` devuelve 5

#### Scenario: Precio con decimales

- **GIVEN** tres unidades de un producto de precio 0.10
- **THEN** `totalPrice` devuelve 0.30 y no 0.30000000000000004

#### Scenario: Carrito vacío

- **WHEN** no hay líneas
- **THEN** `totalItems` y `totalPrice` devuelven 0

### Requirement: Estado transitorio de checkout

`checkoutStep`, `preferenceId`, `paymentStatus` y `error` SHALL vivir solo en memoria. `resetPayment` SHALL devolver el store a su estado inicial. Ninguno de estos valores MUST persistirse.

#### Scenario: Recarga

- **GIVEN** un checkout con preferencia y estado de pago
- **WHEN** se recarga la aplicación
- **THEN** el checkout vuelve al estado inicial

#### Scenario: Reset

- **WHEN** se invoca `resetPayment`
- **THEN** el paso, la preferencia, el estado de pago y el error vuelven a sus valores iniciales

### Requirement: Preferencias de interfaz

Solo `theme` SHALL persistirse, bajo la clave `food-store-ui`. `sidebarOpen` y `toasts` MUST NOT persistirse. El tema inicial SHALL ser el persistido o, si no existe, el preferido por el sistema.

#### Scenario: Tema persistido

- **WHEN** se cambia el tema y se recarga la aplicación
- **THEN** el tema cambia a la vez en el store y en la raíz del documento

#### Scenario: Preferencia del sistema

- **GIVEN** sin tema persistido y con el sistema en modo oscuro
- **WHEN** arranca la aplicación
- **THEN** el tema inicial es oscuro

#### Scenario: Estado de UI no persistido

- **WHEN** se abre la barra lateral o se agrega un toast y se recarga
- **THEN** la barra lateral vuelve a cerrada y no hay toasts

### Requirement: Avisos no bloqueantes

`pushToast` SHALL agregar un aviso con identificador propio y SHALL mantener como máximo tres avisos, descartando el más antiguo. `dismissToast` SHALL quitar el aviso indicado.

#### Scenario: Tope de avisos

- **WHEN** se agregan cuatro avisos
- **THEN** quedan tres y el descartado es el primero

#### Scenario: Descarte

- **WHEN** se descarta un aviso por su identificador
- **THEN** ese aviso desaparece y el resto se conserva

### Requirement: Suscripción por porción de estado

Los componentes SHALL poder suscribirse a una porción del estado. Un cambio en una porción MUST NOT volver a renderizar un componente suscrito solo a otra porción del mismo store.

#### Scenario: Cambio aislado

- **GIVEN** un componente suscrito solo a `theme`
- **WHEN** se agrega un toast
- **THEN** el componente no vuelve a renderizar
