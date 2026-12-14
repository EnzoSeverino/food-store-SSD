import { homePathForRoles } from '@/shared/config/navigation'
import type { Role } from '@/shared/stores/auth-store'

/**
 * Accepts only an internal application path. Rejects absolute URLs, protocol
 * relative paths and the session entry points so the redirect cannot loop.
 */
export function safeRedirectPath(from: unknown): string | null {
  if (typeof from !== 'string' || !from.startsWith('/')) {
    return null
  }

  if (from.startsWith('//')) {
    return null
  }

  const pathname = from.split(/[?#]/)[0]

  if (pathname === '/login' || pathname === '/register') {
    return null
  }

  return from
}

export function postAuthPath(from: unknown, roles: Role[]): string {
  return safeRedirectPath(from) ?? homePathForRoles(roles)
}
