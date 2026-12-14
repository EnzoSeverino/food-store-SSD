# Spec Delta

## MODIFIED Requirements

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
