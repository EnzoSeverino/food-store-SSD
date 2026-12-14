# Proposal

## Why

El shell ya expone la ruta autenticada `/perfil` (US-076), pero la página sigue siendo un placeholder y no existe contrato para consultar o actualizar los datos propios ni para cambiar la contraseña. Sin esta capacidad, las historias US-061, US-062 y US-063 quedan sin implementación observable y cualquier usuario autenticado queda bloqueado para mantener sus datos de acceso.

## What Changes

- Agregar endpoints autenticados de perfil propio para consultar y actualizar los datos del usuario actual (`nombre`, `apellido`, `email`) sin exponer `password_hash` ni permitir cambios de roles.
- Agregar endpoint autenticado para cambio de contraseña que exige la contraseña actual, valida la nueva contraseña y actualiza el hash bcrypt; la contraseña nueva no se almacena en texto plano.
- Definir reglas de validación y errores para perfil: email normalizado y único (conflicto 409), campos obligatorios/formatos inválidos (400), y acceso solo al propio usuario autenticado (401/propiedad por identidad del token).
- Reemplazar el placeholder de `/perfil` por una página de perfil con vista de datos, formulario de edición y formulario de cambio de contraseña, con estados de carga/éxito/error y sincronización del usuario en el store de sesión.
- Agregar pruebas backend y frontend para los flujos de consulta, edición y cambio de contraseña, y actualizar documentación de rutas/endpoints.

## Capabilities

### New Capabilities
- `user-profile`: gestión del perfil propio del usuario autenticado (ver datos, editar datos básicos y cambiar contraseña con verificación de la contraseña actual).

### Modified Capabilities
<!-- None. Existing specs keep their requirements; this change adds a new capability and uses existing auth/rbac/http-api behavior. -->

## Impact

- **Backend**: `app/modules/users/` (nuevo router/service/schemas para perfil propio), posible reutilización de helpers de `app/modules/auth/` (`UserResponse`, normalización/validación), registro del router en `app/main.py`, pruebas en `backend/tests/modules/`.
- **Frontend**: `pages/perfil/` (reemplaza placeholder), nuevo feature de perfil (`features/profile/` o equivalente FSD) con formularios TanStack Form + mutaciones TanStack Query, `shared/api/` contrato tipado de perfil, actualización de `authStore` (`setUser`) tras edición.
- **Datos**: sin migración prevista; usa tabla `usuarios` existente. El modelo actual no incluye `telefono` (mencionado en US-062), por lo que este cambio cubre los campos existentes (`nombre`, `apellido`, `email`).
- **APIs**: nuevos endpoints bajo `/api/v1` para perfil propio y cambio de contraseña (contrato detallado en specs/design).
- **Seguridad**: requiere Bearer válido; no revela existencia de otros usuarios; no expone hashes; aplica reglas de contraseña y unicidad de email.
