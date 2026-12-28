import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()
  return {
    ...actual,
    crearPreferenciaPago: vi.fn(),
  }
})

import { ApiError, crearPreferenciaPago, type PreferenciaPagoResponse } from '@/shared/api'

import { CheckoutProPanel } from './CheckoutProPanel'

const mockedCrearPreferencia = vi.mocked(crearPreferenciaPago)

const preferenceResponse: PreferenciaPagoResponse = {
  pago: {
    id: 1,
    pedido_id: 15,
    mp_payment_id: null,
    mp_status: 'pending',
    mp_status_detail: 'checkout_pro_pending',
    external_reference: '15',
    monto: 2550,
    created_at: '2026-12-27T12:00:00Z',
    updated_at: '2026-12-27T12:00:00Z',
  },
  preference_id: 'pref-123',
  init_point: 'https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=pref-123',
  sandbox_init_point: 'https://sandbox.mercadopago.com.ar/checkout/v1/redirect?pref_id=pref-123',
}

function renderPanel(onRedirect = vi.fn()) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: 0 }, mutations: { retry: 0 } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <CheckoutProPanel pedidoId={15} monto={2550} onRedirect={onRedirect} />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('VITE_API_BASE_URL', 'http://localhost:8000/api/v1')
  vi.stubEnv('VITE_MERCADOPAGO_PUBLIC_KEY', 'APP_USR-prod-key')
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('CheckoutProPanel', () => {
  it('creates preference and redirects to init_point in production', async () => {
    const actor = userEvent.setup()
    const onRedirect = vi.fn()
    mockedCrearPreferencia.mockResolvedValue(preferenceResponse)
    renderPanel(onRedirect)

    await actor.click(screen.getByRole('button', { name: 'Ir a MercadoPago' }))

    await waitFor(() => expect(mockedCrearPreferencia).toHaveBeenCalledWith(15))
    expect(onRedirect).toHaveBeenCalledWith(preferenceResponse.init_point)
  })

  it('prefers sandbox_init_point when using a TEST- public key', async () => {
    vi.stubEnv('VITE_MERCADOPAGO_PUBLIC_KEY', 'TEST-sandbox-key')
    const actor = userEvent.setup()
    const onRedirect = vi.fn()
    mockedCrearPreferencia.mockResolvedValue(preferenceResponse)
    renderPanel(onRedirect)

    await actor.click(screen.getByRole('button', { name: 'Ir a MercadoPago' }))

    await waitFor(() =>
      expect(onRedirect).toHaveBeenCalledWith(preferenceResponse.sandbox_init_point),
    )
  })

  it('prefers sandbox_init_point for APP_USR- keys when VITE_MERCADOPAGO_SANDBOX=true', async () => {
    vi.stubEnv('VITE_MERCADOPAGO_PUBLIC_KEY', 'APP_USR-sandbox-test-account')
    vi.stubEnv('VITE_MERCADOPAGO_SANDBOX', 'true')
    const actor = userEvent.setup()
    const onRedirect = vi.fn()
    mockedCrearPreferencia.mockResolvedValue(preferenceResponse)
    renderPanel(onRedirect)

    await actor.click(screen.getByRole('button', { name: 'Ir a MercadoPago' }))

    await waitFor(() =>
      expect(onRedirect).toHaveBeenCalledWith(preferenceResponse.sandbox_init_point),
    )
  })

  it('uses init_point for TEST- keys when VITE_MERCADOPAGO_SANDBOX=false', async () => {
    vi.stubEnv('VITE_MERCADOPAGO_PUBLIC_KEY', 'TEST-key')
    vi.stubEnv('VITE_MERCADOPAGO_SANDBOX', 'false')
    const actor = userEvent.setup()
    const onRedirect = vi.fn()
    mockedCrearPreferencia.mockResolvedValue(preferenceResponse)
    renderPanel(onRedirect)

    await actor.click(screen.getByRole('button', { name: 'Ir a MercadoPago' }))

    await waitFor(() => expect(onRedirect).toHaveBeenCalledWith(preferenceResponse.init_point))
  })

  it('shows inline error alert when preference creation fails', async () => {
    const actor = userEvent.setup()
    const onRedirect = vi.fn()
    mockedCrearPreferencia.mockRejectedValue(
      new ApiError({
        status: 502,
        type: 'urn:foodstore:error:bad-gateway',
        title: 'Bad Gateway',
      }),
    )
    renderPanel(onRedirect)

    await actor.click(screen.getByRole('button', { name: 'Ir a MercadoPago' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'El servicio no está disponible temporalmente',
    )
    expect(onRedirect).not.toHaveBeenCalled()
  })
})
