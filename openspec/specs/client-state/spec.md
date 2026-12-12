# Client State Specification

## Purpose

Define el estado que el cliente conserva entre recargas (sesión, carrito y preferencia de tema) y el que debe vivir solo en memoria (checkout y avisos), con acciones, derivaciones y límites deterministas.

## Requirements

### Requirement: Sesión persistida

El estado de sesión (access token, refresh token y usuario con id, nombre, email y roles) SHALL persistir en `localStorage` bajo la clave `food-store-auth` y SHALL rehidratarse al recargar. El estado transitorio de carga MUST NOT persistirse.

#### Scenario: Rehidratación

- **GIVEN** una sesión iniciada
- **WHEN** se recarga la aplicación
- **THEN** los tokens y el usuario están disponibles sin una nueva petición

#### Scenario: Estado transitorio fuera del storage

- **WHEN** se inicia sesión con el indicador de carga activo
- **THEN** la entrada persistida no contiene ese indicador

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

### Requirement: Ciclo de vida de la sesión

`login` SHALL guardar tokens y usuario. `updateTokens` SHALL reemplazar los tokens sin modificar el usuario. `logout` SHALL limpiar tokens, usuario y la entrada persistida, y MUST NOT modificar el carrito.

#### Scenario: Login

- **WHEN** se invoca `login` con tokens y usuario
- **THEN** el estado y el storage reflejan la nueva sesión

#### Scenario: Renovación de tokens

- **WHEN** se invoca `updateTokens` con tokens nuevos
- **THEN** los tokens cambian y el usuario se conserva

#### Scenario: Logout

- **GIVEN** una sesión activa y un carrito con ítems
- **WHEN** se invoca `logout`
- **THEN** la sesión y su entrada persistida quedan vacías y el carrito conserva sus ítems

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
