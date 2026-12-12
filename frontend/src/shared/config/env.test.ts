import { describe, expect, it } from 'vitest'

import { parseEnv } from '@/shared/config/env'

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
})
