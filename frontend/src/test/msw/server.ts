import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'

import { api } from '@/shared/api/client'

export const DEFAULT_TEST_API_BASE = 'http://localhost:8000/api/v1'

export function getTestApiBase(): string {
  const configured = api.defaults.baseURL?.trim()
  return configured ? configured.replace(/\/+$/, '') : DEFAULT_TEST_API_BASE
}

export function apiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  return `${getTestApiBase()}${normalizedPath}`
}

/**
 * jsdom enforces CORS preflight checks when Axios uses XHR with credentials and
 * Authorization headers against a different port. Returning explicit CORS
 * headers keeps the real XHR transport intact under MSW.
 */
export const corsPreflightHandler = http.options(/\/api\/v1\//, ({ request }) => {
  const origin = request.headers.get('origin') ?? 'http://localhost:3000'
  return new HttpResponse(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers':
        'Authorization, Content-Type, Accept, Idempotency-Key, X-Requested-With',
    },
  })
})

export const mswServer = setupServer(corsPreflightHandler)
