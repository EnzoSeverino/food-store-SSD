import { homePathForRoles } from '@/shared/config/navigation'
import type { Role } from '@/shared/stores/auth-store'

// biome-ignore lint/suspicious/noControlCharactersInRegex: intentional check rejecting ASCII control chars in redirect paths
const CONTROL_CHARS_PATTERN = /[\u0000-\u001f\u007f]/
const DUMMY_ORIGIN = 'https://foodstore.local'

function normalizePathname(pathname: string): string {
  const trimmed = pathname.replace(/\/+$/, '')
  return trimmed === '' ? '/' : trimmed
}

/**
 * Checks whether the given roles can access an internal pathname. Aligned with
 * `app/router.tsx` and `shared/config/navigation.ts` so post-login redirects
 * never land on a guaranteed 403 page.
 */
export function canRolesAccessPath(pathname: string, roles: Role[]): boolean {
  const normalized = normalizePathname(pathname)

  if (normalized === '/' || normalized.startsWith('/productos/')) {
    return true
  }

  if (normalized === '/perfil' || normalized === '/direcciones') {
    return roles.length > 0
  }

  if (
    normalized === '/checkout' ||
    normalized === '/carrito' ||
    normalized === '/pedidos' ||
    normalized.startsWith('/pedidos/') ||
    normalized.startsWith('/pagar/')
  ) {
    return roles.some((role) => role === 'CLIENT' || role === 'ADMIN')
  }

  if (
    normalized === '/gestion/productos' ||
    normalized === '/gestion/categorias' ||
    normalized === '/gestion/ingredientes' ||
    normalized === '/gestion/stock'
  ) {
    return roles.some((role) => role === 'STOCK' || role === 'ADMIN')
  }

  if (normalized === '/gestion/pedidos') {
    return roles.some((role) => role === 'PEDIDOS' || role === 'ADMIN')
  }

  if (normalized === '/admin' || normalized.startsWith('/admin/')) {
    return roles.includes('ADMIN')
  }

  return true
}

/**
 * Accepts only an internal application path. Rejects absolute URLs, protocol
 * relative paths, backslashes, control characters, cross-origin URLs and the
 * session entry points (including trailing slashes) so redirects cannot loop
 * or escape the origin.
 */
export function safeRedirectPath(from: unknown): string | null {
  if (typeof from !== 'string' || !from.startsWith('/')) {
    return null
  }

  if (from.startsWith('//') || from.includes('\\') || CONTROL_CHARS_PATTERN.test(from)) {
    return null
  }

  let parsed: URL
  try {
    parsed = new URL(from, DUMMY_ORIGIN)
  } catch {
    return null
  }

  if (parsed.origin !== DUMMY_ORIGIN) {
    return null
  }

  const normalizedPath = normalizePathname(parsed.pathname)

  if (normalizedPath === '/login' || normalizedPath === '/register') {
    return null
  }

  return `${parsed.pathname}${parsed.search}${parsed.hash}`
}

export function postAuthPath(from: unknown, roles: Role[]): string {
  const safe = safeRedirectPath(from)

  if (safe) {
    const pathname = safe.split(/[?#]/)[0]
    if (canRolesAccessPath(pathname, roles)) {
      return safe
    }
  }

  return homePathForRoles(roles)
}
