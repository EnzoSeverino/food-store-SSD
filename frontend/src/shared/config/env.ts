export interface AppEnv {
  apiBaseUrl: string
  mpPublicKey?: string
  mpSandbox?: boolean
  googleClientId?: string
}

export type EnvResult =
  { ok: true; env: AppEnv } | { ok: false; variable: 'VITE_API_BASE_URL'; reason: string }

const REQUIRED_VARIABLE = 'VITE_API_BASE_URL' as const

function parseBooleanFlag(value: string | undefined): boolean | undefined {
  const normalized = value?.trim().toLowerCase()
  if (normalized === 'true' || normalized === '1') {
    return true
  }
  if (normalized === 'false' || normalized === '0') {
    return false
  }
  return undefined
}

export function parseEnv(source: Record<string, string | undefined>): EnvResult {
  const rawBaseUrl = source.VITE_API_BASE_URL?.trim()

  if (!rawBaseUrl) {
    return {
      ok: false,
      variable: REQUIRED_VARIABLE,
      reason: 'La variable VITE_API_BASE_URL es obligatoria.',
    }
  }

  let url: URL
  try {
    url = new URL(rawBaseUrl)
  } catch {
    return {
      ok: false,
      variable: REQUIRED_VARIABLE,
      reason: 'VITE_API_BASE_URL debe ser una URL absoluta.',
    }
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return {
      ok: false,
      variable: REQUIRED_VARIABLE,
      reason: 'VITE_API_BASE_URL debe usar el protocolo http o https.',
    }
  }

  const mpPublicKey = source.VITE_MERCADOPAGO_PUBLIC_KEY?.trim()
  const mpSandbox = parseBooleanFlag(source.VITE_MERCADOPAGO_SANDBOX)
  const googleClientId = source.VITE_GOOGLE_CLIENT_ID?.trim()

  return {
    ok: true,
    env: {
      apiBaseUrl: rawBaseUrl.replace(/\/+$/, ''),
      ...(mpPublicKey ? { mpPublicKey } : {}),
      ...(mpSandbox !== undefined ? { mpSandbox } : {}),
      ...(googleClientId ? { googleClientId } : {}),
    },
  }
}

export function loadEnv(): EnvResult {
  return parseEnv({
    VITE_API_BASE_URL: import.meta.env.VITE_API_BASE_URL,
    VITE_MERCADOPAGO_PUBLIC_KEY: import.meta.env.VITE_MERCADOPAGO_PUBLIC_KEY,
    VITE_MERCADOPAGO_SANDBOX: import.meta.env.VITE_MERCADOPAGO_SANDBOX,
    VITE_GOOGLE_CLIENT_ID: import.meta.env.VITE_GOOGLE_CLIENT_ID,
  })
}

export function getMpPublicKey(): string | null {
  const result = loadEnv()
  if (!result.ok) {
    return null
  }
  const key = result.env.mpPublicKey?.trim()
  return key ? key : null
}

export function isMpSandbox(publicKeyOverride?: string | null): boolean {
  const result = loadEnv()
  if (result.ok && result.env.mpSandbox !== undefined) {
    return result.env.mpSandbox
  }
  const key =
    publicKeyOverride !== undefined
      ? publicKeyOverride
      : result.ok
        ? (result.env.mpPublicKey ?? null)
        : null
  return Boolean(key?.trim().startsWith('TEST-'))
}

export function getGoogleClientId(): string | null {
  const result = loadEnv()
  if (!result.ok) {
    return null
  }
  const key = result.env.googleClientId?.trim()
  return key ? key : null
}
