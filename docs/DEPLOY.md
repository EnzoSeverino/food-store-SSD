# Guía de Deploy a Producción — Food Store v2

Guía operativa concisa para desplegar **Food Store v2** siguiendo la arquitectura recomendada (**Vercel** para frontend SPA + **Render o Railway** para backend FastAPI, PostgreSQL y Redis).

---

## 1. Arquitectura de producción

| Componente | Plataforma recomendada | Artefacto en repo |
|------------|------------------------|-------------------|
| Frontend SPA (React + Vite) | **Vercel** | `frontend/vercel.json` |
| Backend API (FastAPI + Uvicorn) | **Render** o **Railway** | `backend/Dockerfile`, `backend/.dockerignore` |
| Base de datos | **PostgreSQL 15/16 gestionado** (Render Postgres / Railway Postgres) | `backend/alembic/` |
| Rate limiting distribuido | **Redis gestionado** (Render Key Value / Railway Redis) | `RATE_LIMIT_STORAGE_URI` |
| Purga diaria de refresh tokens | **Cron Job** (Render Cron / Railway Cron) | `python -m app.modules.refreshtokens.purge` |

---

## 2. Backend (Render o Railway)

### Build y arranque
- **Root Directory:** `backend`
- **Build:** `backend/Dockerfile` (`python:3.12-slim`, usuario no-root `appuser`, `WEB_CONCURRENCY=2`).
- **Puerto:** la variable `PORT` la inyecta la plataforma (`8000` por defecto).
- **Healthchecks:**
  - Liveness: `GET /health` → `200 {"status": "ok"}`
  - Readiness: `GET /health/ready` → `200 {"status": "ok", "database": "ok"}` (`503` si PostgreSQL no responde)

> **Importante sobre `TRUSTED_PROXIES` y `uvicorn`:**  
> El `Dockerfile` **no** pasa `--forwarded-allow-ips='*'` a Uvicorn porque reescribiría `request.client.host` antes de `app/core/rate_limit.py`. La resolución de IP real se realiza en `get_client_ip()` recorriendo `X-Forwarded-For` de derecha a izquierda únicamente cuando el peer directo coincide con los IPs/CIDRs configurados en `TRUSTED_PROXIES`.

### Migraciones y seed inicial (Release / Pre-deploy)
1. **Pre-deploy command** (en cada deploy):
   ```bash
   alembic upgrade head
   ```
2. **Seed inicial idempotente** (ejecutar una vez tras el primer deploy, o cuando cambien datos de referencia):
   ```bash
   python -m app.db.seed
   ```
   Requiere `ADMIN_EMAIL`, `ADMIN_PASSWORD` y `ADMIN_NOMBRE`. Una vez creado el administrador inicial se pueden retirar `ADMIN_PASSWORD` y credenciales de bootstrap del entorno si se prefiere (el seed no sobrescribe contraseñas existentes).

### Variables de entorno de producción (backend)

| Variable | Requerida | Valor recomendado / notas |
|----------|-----------|---------------------------|
| `ENVIRONMENT` | Sí | `production` (desactiva `/docs`, `/redoc`, `/openapi.json`, fuerza `COOKIE_SECURE=true` y activa HSTS) |
| `ENABLE_DOCS` | No | Omitir o `false` en producción |
| `DATABASE_URL` | Sí | DSN de PostgreSQL gestionado (`postgresql://...` o `postgres://...`; `config.py` lo normaliza a `postgresql+psycopg://`) |
| `DB_POOL_SIZE` | No | `10` (ajustar según conexiones máximas del plan y `WEB_CONCURRENCY`) |
| `DB_MAX_OVERFLOW` | No | `20` |
| `DB_POOL_RECYCLE` | No | `1800` |
| `DB_POOL_TIMEOUT` | No | `30` |
| `SECRET_KEY` | Sí | Cadena aleatoria criptográfica **≥ 64 caracteres** |
| `BCRYPT_ROUNDS` | No | `12` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | No | `30` |
| `REFRESH_TOKEN_EXPIRE_DAYS` | No | `7` |
| `COOKIE_SECURE` | No | `true` (por defecto es `true` en `staging`/`production`) |
| `COOKIE_SAMESITE` | Sí | Ver sección 3 (`lax` con mismo sitio/proxy o `none` cross-site) |
| `JWT_ISSUER` | No | `food-store-api` |
| `JWT_AUDIENCE` | No | `food-store-client` |
| `CORS_ORIGINS` | Sí | Origen exacto del frontend, sin wildcard `*` (ej. `https://tu-app.vercel.app`) |
| `FRONTEND_URL` | Sí | URL pública del frontend usada para `back_urls` de MercadoPago Checkout Pro (ej. `https://tu-app.vercel.app`) |
| `RATE_LIMIT_STORAGE_URI` | Sí | `redis://...` (obligatorio con `WEB_CONCURRENCY > 1` para compartir límites entre workers; el paquete `redis` está incluido en `backend/requirements.txt`) |
| `RATE_LIMIT_DEFAULT` | No | `200/minute` |
| `TRUSTED_PROXIES` | Recomendado | Lista separada por comas de IPs/CIDRs del load balancer/proxy de la plataforma |
| `MP_ACCESS_TOKEN` | Sí | Credencial productiva de MercadoPago (`APP_USR-...` en prod, `TEST-...` en sandbox) |
| `MP_PUBLIC_KEY` | Sí | Public key de MercadoPago correspondiente |
| `MP_WEBHOOK_SECRET` | Sí | Secreto para validar `x-signature` en `POST /api/v1/pagos/webhook` |
| `MP_NOTIFICATION_URL` | Sí | `https://<tu-api>/api/v1/pagos/webhook` (debe ser HTTPS público) |
| `GOOGLE_CLIENT_ID` | Opcional | Client ID de Google Identity Services (si se omite, el login con Google queda deshabilitado) |
| `BUSINESS_TIMEZONE` | No | `America/Argentina/Buenos_Aires` |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_NOMBRE` | Solo seed | Requeridas únicamente al correr `python -m app.db.seed` |

---

## 3. Cookies `HttpOnly` cross-site entre Vercel y Render/Railway

El backend emite el `refresh_token` en una cookie `HttpOnly` con `Path=/api/v1/auth` y el frontend envía `withCredentials: true`.  
Cuando el frontend (`https://tu-app.vercel.app`) y el backend (`https://tu-api.onrender.com` o `https://tu-api.up.railway.app`) viven en dominios raíz distintos (**cross-site / eTLD+1 diferentes**):

- Con `COOKIE_SAMESITE=lax`, el navegador **no envía** la cookie `refresh_token` en peticiones XHR/fetch cross-site, por lo que la sesión se pierde al recargar (`F5`) aunque el login responda `200`.

### Opción 1 — Cross-site directo (sin dominio propio ni rewrite)
- Backend:
  - `COOKIE_SECURE=true`
  - `COOKIE_SAMESITE=none`
  - `CORS_ORIGINS=https://tu-app.vercel.app`
- **Advertencia:** navegadores con protección estricta contra cookies de terceros (Safari ITP, Firefox ETP, Chrome modo incógnito / restricciones de 3rd-party cookies) pueden bloquear o particionar la cookie `refresh_token` y romper la renovación de sesión.

### Opción 2 (Recomendada) — Same-site para evitar bloqueos de cookies de terceros

#### Alternativa 2a: Mismo dominio padre (ideal en producción)
Asignar subdominios del mismo dominio raíz:
- Frontend (Vercel): `https://app.tudominio.com`
- Backend (Render/Railway): `https://api.tudominio.com`

Al compartir `tudominio.com` (mismo eTLD+1), el navegador considera la comunicación **same-site**, permitiendo:
- `COOKIE_SECURE=true`
- `COOKIE_SAMESITE=lax`
- `CORS_ORIGINS=https://app.tudominio.com`
- `FRONTEND_URL=https://app.tudominio.com`

#### Alternativa 2b: Rewrite proxy `/api/:path*` en `frontend/vercel.json`
Si no se cuenta con dominio propio, se puede proxyear `/api/*` a través del mismo origen de Vercel colocando la regla **antes** del catch-all SPA `/(.*)`:

```json
{
  "rewrites": [
    {
      "source": "/api/:path*",
      "destination": "https://<tu-api>.onrender.com/api/:path*"
    },
    {
      "source": "/(.*)",
      "destination": "/index.html"
    }
  ],
  "headers": [
    {
      "source": "/(.*)",
      "headers": [
        { "key": "X-Content-Type-Options", "value": "nosniff" },
        { "key": "X-Frame-Options", "value": "DENY" },
        { "key": "Referrer-Policy", "value": "strict-origin-when-cross-origin" }
      ]
    }
  ]
}
```

Con este rewrite:
- Frontend (Vercel): `VITE_API_BASE_URL=https://tu-app.vercel.app/api/v1` (recordar que el frontend exige URL absoluta `http`/`https` con `/api/v1`).
- Backend: `COOKIE_SECURE=true` y `COOKIE_SAMESITE=lax` (la cookie viaja same-origin).
- **Nota:** `POST /api/v1/pagos/webhook` debe seguir apuntando directamente a `https://<tu-api>.onrender.com/api/v1/pagos/webhook` en `MP_NOTIFICATION_URL` para evitar latencia/timeouts intermedios del proxy.

---

## 4. Frontend (Vercel)

- **Root Directory:** `frontend`
- **Framework Preset:** Vite
- **Node.js Version:** `24` (alineado con `frontend/.nvmrc`)
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Configuración incluida:** `frontend/vercel.json` (rewrite SPA + headers `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`).

### Variables de entorno (Vercel)

| Variable | Requerida | Valor recomendado / notas |
|----------|-----------|---------------------------|
| `VITE_API_BASE_URL` | Sí | URL absoluta incluyendo `/api/v1` (ej. `https://api.tudominio.com/api/v1` o `https://tu-app.vercel.app/api/v1` con rewrite) |
| `VITE_MERCADOPAGO_PUBLIC_KEY` | Sí (para Tarjeta) | Public key de MercadoPago |
| `VITE_GOOGLE_CLIENT_ID` | Opcional | Mismo Client ID que `GOOGLE_CLIENT_ID` en backend (si se omite, el botón de Google se oculta) |
| `VITE_MERCADOPAGO_SANDBOX` | No | Omitir o `false` en producción real. Usar `true` únicamente en staging/sandbox con cuentas de prueba `APP_USR-...` |

---

## 5. Cron de mantenimiento de `refresh_tokens`

Programar un **Cron Job diario** en Render o Railway reutilizando la imagen/repositorio del backend con las variables `DATABASE_URL` y `SECRET_KEY`:

```bash
python -m app.modules.refreshtokens.purge --retention-days 30
```

Elimina refresh tokens expirados o revocados con más de 30 días de antigüedad (mantiene la tabla acotada sin perder trazabilidad reciente de reuse detection).

---

## 6. Checklist de integraciones y smoke test post-deploy

### Integraciones externas
- [ ] **MercadoPago:** credenciales productivas cargadas; `MP_NOTIFICATION_URL=https://<api>/api/v1/pagos/webhook`; `MP_WEBHOOK_SECRET` configurado; eventos `payment` (Checkout Pro) y `order` (CardPayment Brick) habilitados en el panel de desarrolladores.
- [ ] **Google OAuth (si está activo):** en Google Cloud Console, agregar el origen exacto del frontend en *Authorized JavaScript origins* (ej. `https://app.tudominio.com`).

### Verificación post-deploy
- [ ] `GET https://<api>/health` → `200 {"status":"ok"}`.
- [ ] `GET https://<api>/health/ready` → `200 {"status":"ok","database":"ok"}`.
- [ ] `GET https://<api>/docs` → `404` (documentación deshabilitada en `ENVIRONMENT=production`).
- [ ] Headers de seguridad presentes (`Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`).
- [ ] Login con usuario real y recarga (`F5`): `POST /api/v1/auth/refresh` devuelve `200` y conserva la sesión.
- [ ] Login con Google (si `GOOGLE_CLIENT_ID` está configurado).
- [ ] Catálogo, carrito, checkout y pago (`EFECTIVO`, `TARJETA`, `MERCADOPAGO` Checkout Pro + retorno a `/pagar/:id/resultado` + recepción real de webhook).
- [ ] Probar ejecución manual del job de purga de `refresh_tokens` sin errores.
