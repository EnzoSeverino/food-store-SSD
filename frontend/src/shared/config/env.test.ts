import { afterEach, describe, expect, it, vi } from 'vitest'

import { getGoogleClientId, getMpPublicKey, isMpSandbox, parseEnv } from '@/shared/config/env'

const baseUrl = 'http://localhost:8000/api/v1'

describe('parseEnv', () => {
  it('fails when the API base URL is missing and names the variable', () => {
    const result = parseEnv({})

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.variable).toBe('VITE_API_BASE_URL')
      expect(result.reason).toContain('VITE_API_BASE_URL')
    }
  })

  it('fails when the API base URL is relative', () => {
    const result = parseEnv({ VITE_API_BASE_URL: '/api/v1' })

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.variable).toBe('VITE_API_BASE_URL')
    }
  })

  it('fails when the protocol is not http or https', () => {
    const result = parseEnv({ VITE_API_BASE_URL: 'ftp://localhost:8000/api/v1' })

    expect(result.ok).toBe(false)
  })

  it('strips trailing slashes so requests do not double the separator', () => {
    const result = parseEnv({ VITE_API_BASE_URL: `${baseUrl}/` })

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.env.apiBaseUrl).toBe(baseUrl)
      expect(`${result.env.apiBaseUrl}/productos`).toBe('http://localhost:8000/api/v1/productos')
    }
  })

  it('succeeds without the MercadoPago key', () => {
    const result = parseEnv({ VITE_API_BASE_URL: baseUrl })

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.env.mpPublicKey).toBeUndefined()
    }
  })

  it('treats an empty MercadoPago key as absent', () => {
    const result = parseEnv({ VITE_API_BASE_URL: baseUrl, VITE_MERCADOPAGO_PUBLIC_KEY: '   ' })

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.env.mpPublicKey).toBeUndefined()
    }
  })

  it('keeps the MercadoPago key when present', () => {
    const result = parseEnv({
      VITE_API_BASE_URL: baseUrl,
      VITE_MERCADOPAGO_PUBLIC_KEY: ' TEST-123 ',
    })

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.env.mpPublicKey).toBe('TEST-123')
    }
  })

  it('handles VITE_GOOGLE_CLIENT_ID optionally', () => {
    const empty = parseEnv({ VITE_API_BASE_URL: baseUrl, VITE_GOOGLE_CLIENT_ID: '   ' })
    expect(empty.ok).toBe(true)
    if (empty.ok) {
      expect(empty.env.googleClientId).toBeUndefined()
    }

    const present = parseEnv({
      VITE_API_BASE_URL: baseUrl,
      VITE_GOOGLE_CLIENT_ID: ' 123.apps.googleusercontent.com ',
    })
    expect(present.ok).toBe(true)
    if (present.ok) {
      expect(present.env.googleClientId).toBe('123.apps.googleusercontent.com')
    }
  })

  it('parses VITE_MERCADOPAGO_SANDBOX boolean flags optionally', () => {
    for (const truthy of ['true', 'TRUE', ' true ', '1']) {
      const result = parseEnv({ VITE_API_BASE_URL: baseUrl, VITE_MERCADOPAGO_SANDBOX: truthy })
      expect(result.ok).toBe(true)
      if (result.ok) {
        expect(result.env.mpSandbox).toBe(true)
      }
    }

    for (const falsy of ['false', 'FALSE', ' false ', '0']) {
      const result = parseEnv({ VITE_API_BASE_URL: baseUrl, VITE_MERCADOPAGO_SANDBOX: falsy })
      expect(result.ok).toBe(true)
      if (result.ok) {
        expect(result.env.mpSandbox).toBe(false)
      }
    }

    for (const unset of ['', '   ', 'maybe', undefined]) {
      const result = parseEnv({ VITE_API_BASE_URL: baseUrl, VITE_MERCADOPAGO_SANDBOX: unset })
      expect(result.ok).toBe(true)
      if (result.ok) {
        expect(result.env.mpSandbox).toBeUndefined()
      }
    }
  })
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('getMpPublicKey', () => {
  it('returns the trimmed public key when configured', () => {
    vi.stubEnv('VITE_API_BASE_URL', baseUrl)
    vi.stubEnv('VITE_MERCADOPAGO_PUBLIC_KEY', ' TEST-abc ')

    expect(getMpPublicKey()).toBe('TEST-abc')
  })

  it('returns null when the public key is missing or whitespace', () => {
    vi.stubEnv('VITE_API_BASE_URL', baseUrl)
    vi.stubEnv('VITE_MERCADOPAGO_PUBLIC_KEY', '')

    expect(getMpPublicKey()).toBeNull()

    vi.stubEnv('VITE_MERCADOPAGO_PUBLIC_KEY', '   ')

    expect(getMpPublicKey()).toBeNull()
  })

  it('returns null when the environment is invalid', () => {
    vi.stubEnv('VITE_API_BASE_URL', '')
    vi.stubEnv('VITE_MERCADOPAGO_PUBLIC_KEY', 'TEST-abc')

    expect(getMpPublicKey()).toBeNull()
  })
})

describe('isMpSandbox', () => {
  it('prefers explicit VITE_MERCADOPAGO_SANDBOX over key prefix', () => {
    vi.stubEnv('VITE_API_BASE_URL', baseUrl)
    vi.stubEnv('VITE_MERCADOPAGO_PUBLIC_KEY', 'APP_USR-test-account-key')
    vi.stubEnv('VITE_MERCADOPAGO_SANDBOX', 'true')
    expect(isMpSandbox()).toBe(true)

    vi.stubEnv('VITE_MERCADOPAGO_PUBLIC_KEY', 'TEST-key')
    vi.stubEnv('VITE_MERCADOPAGO_SANDBOX', 'false')
    expect(isMpSandbox()).toBe(false)
    expect(isMpSandbox('TEST-override-key')).toBe(false)
  })

  it('falls back to TEST- prefix when VITE_MERCADOPAGO_SANDBOX is unset', () => {
    vi.stubEnv('VITE_API_BASE_URL', baseUrl)
    vi.stubEnv('VITE_MERCADOPAGO_SANDBOX', '')
    vi.stubEnv('VITE_MERCADOPAGO_PUBLIC_KEY', 'TEST-sandbox-key')
    expect(isMpSandbox()).toBe(true)

    vi.stubEnv('VITE_MERCADOPAGO_PUBLIC_KEY', 'APP_USR-prod-key')
    expect(isMpSandbox()).toBe(false)
    expect(isMpSandbox('TEST-override-key')).toBe(true)
    expect(isMpSandbox('APP_USR-override-key')).toBe(false)
  })
})

describe('getGoogleClientId', () => {
  it('returns trimmed client id when configured and null otherwise', () => {
    vi.stubEnv('VITE_API_BASE_URL', baseUrl)
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', ' client-id.apps.googleusercontent.com ')
    expect(getGoogleClientId()).toBe('client-id.apps.googleusercontent.com')

    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', '   ')
    expect(getGoogleClientId()).toBeNull()
  })
})
