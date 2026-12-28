import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/shared/api'

import { INVALID_GOOGLE_TOKEN_MESSAGE } from '../model/errors'
import { GoogleSignInButton } from './GoogleSignInButton'

afterEach(() => {
  delete window.google
  vi.unstubAllEnvs()
})

describe('GoogleSignInButton', () => {
  it('renders nothing when VITE_GOOGLE_CLIENT_ID is not configured', () => {
    vi.stubEnv('VITE_API_BASE_URL', 'http://localhost:8000/api/v1')
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', '')

    const { container } = render(<GoogleSignInButton onCredential={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('initializes Google Identity Services and invokes onCredential when callback fires', async () => {
    let capturedCallback: ((response: { credential?: string }) => void) | undefined
    const initialize = vi.fn(
      (config: { callback: (response: { credential?: string }) => void }) => {
        capturedCallback = config.callback
      },
    )
    const renderButton = vi.fn()
    window.google = {
      accounts: {
        id: {
          initialize,
          renderButton,
        },
      },
    }

    const onCredential = vi.fn()
    render(
      <GoogleSignInButton
        clientId="test-client-id.apps.googleusercontent.com"
        onCredential={onCredential}
      />,
    )

    expect(screen.getByText('o continuá con')).toBeInTheDocument()
    await waitFor(() => expect(initialize).toHaveBeenCalledTimes(1))
    expect(renderButton).toHaveBeenCalledTimes(1)

    capturedCallback?.({ credential: 'google-id-token-xyz' })
    expect(onCredential).toHaveBeenCalledWith('google-id-token-xyz')
  })

  it('shows inline mapped error message when provided', () => {
    window.google = {
      accounts: {
        id: {
          initialize: vi.fn(),
          renderButton: vi.fn(),
        },
      },
    }

    render(
      <GoogleSignInButton
        clientId="test-client-id.apps.googleusercontent.com"
        onCredential={vi.fn()}
        error={
          new ApiError({
            status: 401,
            type: 'urn:foodstore:error:invalid-google-token',
            title: 'Unauthorized',
          })
        }
      />,
    )

    expect(screen.getByRole('alert')).toHaveTextContent(INVALID_GOOGLE_TOKEN_MESSAGE)
  })
})
