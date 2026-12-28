import { useEffect, useRef, useState } from 'react'

import { getGoogleClientId } from '@/shared/config/env'
import { Alert } from '@/shared/ui'

import { mapAuthError } from '../model/errors'

const GSI_SCRIPT_SRC = 'https://accounts.google.com/gsi/client'

interface GoogleCredentialResponse {
  credential?: string
}

interface GoogleIdentityAccounts {
  id: {
    initialize: (config: {
      client_id: string
      callback: (response: GoogleCredentialResponse) => void
    }) => void
    renderButton: (
      parent: HTMLElement,
      options: {
        theme?: 'outline' | 'filled_blue' | 'filled_black'
        size?: 'large' | 'medium' | 'small'
        text?: 'signin_with' | 'signup_with' | 'continue_with'
        shape?: 'rectangular' | 'pill'
        width?: number
        locale?: string
      },
    ) => void
  }
}

declare global {
  interface Window {
    google?: {
      accounts?: GoogleIdentityAccounts
    }
  }
}

let gsiScriptPromise: Promise<void> | null = null

function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.resolve()
  }
  if (window.google?.accounts?.id) {
    return Promise.resolve()
  }
  if (gsiScriptPromise) {
    return gsiScriptPromise
  }

  gsiScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GSI_SCRIPT_SRC}"]`)
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true })
      existing.addEventListener('error', () => reject(new Error('Failed to load Google script')), {
        once: true,
      })
      return
    }

    const script = document.createElement('script')
    script.src = GSI_SCRIPT_SRC
    script.async = true
    script.defer = true
    script.onload = () => resolve()
    script.onerror = () => {
      gsiScriptPromise = null
      reject(new Error('Failed to load Google script'))
    }
    document.head.appendChild(script)
  })

  return gsiScriptPromise
}

export interface GoogleSignInButtonProps {
  onCredential: (credential: string) => void | Promise<void>
  clientId?: string | null
  error?: unknown
  isPending?: boolean
  text?: 'continue_with' | 'signin_with' | 'signup_with'
}

export function GoogleSignInButton({
  onCredential,
  clientId: propClientId,
  error,
  isPending = false,
  text = 'continue_with',
}: GoogleSignInButtonProps) {
  const clientId = propClientId === undefined ? getGoogleClientId() : propClientId
  const containerRef = useRef<HTMLDivElement | null>(null)
  const onCredentialRef = useRef(onCredential)
  const [loadError, setLoadError] = useState(false)

  useEffect(() => {
    onCredentialRef.current = onCredential
  }, [onCredential])

  useEffect(() => {
    if (!clientId) {
      return
    }

    let cancelled = false
    setLoadError(false)

    void loadGoogleIdentityScript()
      .then(() => {
        if (cancelled || !containerRef.current || !window.google?.accounts?.id) {
          return
        }

        containerRef.current.innerHTML = ''
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: (response) => {
            if (response.credential) {
              void onCredentialRef.current(response.credential)
            }
          },
        })
        window.google.accounts.id.renderButton(containerRef.current, {
          theme: 'outline',
          size: 'large',
          text,
          shape: 'rectangular',
          width: 360,
          locale: 'es',
        })
      })
      .catch(() => {
        if (!cancelled) {
          setLoadError(true)
        }
      })

    return () => {
      cancelled = true
    }
  }, [clientId, text])

  if (!clientId) {
    return null
  }

  const mappedError = mapAuthError(error).form

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3 text-xs font-medium text-ink-subtle">
        <span className="h-px flex-1 bg-border" aria-hidden="true" />
        <span>o continuá con</span>
        <span className="h-px flex-1 bg-border" aria-hidden="true" />
      </div>

      {mappedError ? <Alert variant="error">{mappedError}</Alert> : null}
      {loadError ? (
        <Alert variant="error">
          No pudimos cargar el botón de Google. Revisá tu conexión e intentá de nuevo.
        </Alert>
      ) : null}

      <div
        className={
          isPending
            ? 'pointer-events-none flex min-h-11 justify-center opacity-60'
            : 'flex min-h-11 justify-center'
        }
        aria-busy={isPending}
      >
        <div ref={containerRef} data-testid="google-signin-container" />
      </div>
    </div>
  )
}
