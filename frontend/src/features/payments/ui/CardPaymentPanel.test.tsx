import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const sdkMocks = vi.hoisted(() => ({
  initMercadoPago: vi.fn(),
  initializationRefs: [] as Array<{ amount: number }>,
  formData: {
    token: 'tok-1',
    payment_method_id: 'master',
    installments: 3,
    issuer_id: 'issuer-9',
  } as {
    token: string
    payment_method_id: string
    payment_type_id?: string
    installments: number
    issuer_id?: string
    payer?: {
      identification?: {
        type?: string
        number?: string
      }
    }
  },
}))

vi.mock('@mercadopago/sdk-react', () => ({
  initMercadoPago: sdkMocks.initMercadoPago,
  CardPayment: (props: {
    initialization: { amount: number }
    onSubmit: (data: typeof sdkMocks.formData) => Promise<void>
    onReady?: () => void
    onError?: (error: { type: string; cause?: string }) => void
  }) => {
    sdkMocks.initializationRefs.push(props.initialization)
    return (
      <div data-testid="card-payment-brick">
        <span data-testid="brick-amount">{props.initialization.amount}</span>
        <button type="button" onClick={() => props.onReady?.()}>
          brick-ready
        </button>
        <button type="button" onClick={() => props.onError?.({ type: 'fatal' })}>
          brick-error
        </button>
        <button
          type="button"
          onClick={() =>
            props.onError?.({ type: 'non_critical', cause: 'fields_validation_failed' })
          }
        >
          brick-validation-error
        </button>
        <button type="button" onClick={() => void props.onSubmit(sdkMocks.formData)}>
          brick-submit
        </button>
      </div>
    )
  },
}))

const envMocks = vi.hoisted(() => ({
  getMpPublicKey: vi.fn<() => string | null>(),
}))

vi.mock('@/shared/config/env', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/config/env')>()
  return {
    ...actual,
    getMpPublicKey: envMocks.getMpPublicKey,
  }
})

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()
  return {
    ...actual,
    crearPago: vi.fn(),
  }
})

import { ApiError, crearPago, type PagoResponse } from '@/shared/api'

import { CardPaymentPanel, resetMercadoPagoSdkInitForTests } from './CardPaymentPanel'

const mockedCrearPago = vi.mocked(crearPago)

const approvedPago: PagoResponse = {
  id: 1,
  pedido_id: 15,
  mp_payment_id: 'ORD-123',
  mp_status: 'approved',
  mp_status_detail: 'accredited',
  external_reference: '15',
  monto: 2550,
  created_at: '2026-12-21T12:00:00Z',
  updated_at: '2026-12-21T12:01:00Z',
}

function renderPanel(overrides: { onSuccess?: (pago: PagoResponse) => void } = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: 0 }, mutations: { retry: 0 } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <CardPaymentPanel pedidoId={15} monto={2550} onSuccess={overrides.onSuccess} />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('VITE_API_BASE_URL', 'http://localhost:8000/api/v1')
  vi.stubEnv('VITE_MERCADOPAGO_SANDBOX', '')
  resetMercadoPagoSdkInitForTests()
  sdkMocks.initializationRefs = []
  envMocks.getMpPublicKey.mockReturnValue('TEST-public-key')
  sdkMocks.formData = {
    token: 'tok-1',
    payment_method_id: 'master',
    installments: 3,
    issuer_id: 'issuer-9',
  }
  mockedCrearPago.mockReset()
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('CardPaymentPanel', () => {
  it('shows a configuration message and no brick when the public key is missing', () => {
    envMocks.getMpPublicKey.mockReturnValue(null)

    renderPanel()

    expect(screen.getByRole('alert')).toHaveTextContent('VITE_MERCADOPAGO_PUBLIC_KEY')
    expect(screen.queryByTestId('card-payment-brick')).not.toBeInTheDocument()
    expect(sdkMocks.initMercadoPago).not.toHaveBeenCalled()
  })

  it('initializes the SDK and renders the brick with the order amount', () => {
    renderPanel()

    expect(sdkMocks.initMercadoPago).toHaveBeenCalledWith('TEST-public-key', {
      locale: 'es-AR',
    })
    expect(screen.getByTestId('brick-amount')).toHaveTextContent('2550')
    expect(screen.getByText('Cargando formulario de pago...')).toBeInTheDocument()
  })

  it('submits only tokenized fields and calls onSuccess', async () => {
    const actor = userEvent.setup()
    const onSuccess = vi.fn()
    mockedCrearPago.mockResolvedValue(approvedPago)
    const { container } = renderPanel({ onSuccess })

    await actor.click(screen.getByRole('button', { name: 'brick-submit' }))

    await waitFor(() => expect(mockedCrearPago).toHaveBeenCalledTimes(1))
    expect(mockedCrearPago).toHaveBeenCalledWith({
      pedido_id: 15,
      card_token: 'tok-1',
      payment_method_id: 'master',
      installments: 3,
      issuer_id: 'issuer-9',
    })
    const payload = mockedCrearPago.mock.calls[0][0]
    expect(Object.keys(payload).sort()).toEqual(
      ['card_token', 'installments', 'issuer_id', 'payment_method_id', 'pedido_id'].sort(),
    )
    expect(payload).not.toHaveProperty('card_number')
    expect(payload).not.toHaveProperty('cvv')
    expect(payload).not.toHaveProperty('expiration')
    expect(container.querySelector('input[name="card_number"]')).toBeNull()
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith(approvedPago))
  })

  it('omits issuer_id when the brick does not provide it', async () => {
    const actor = userEvent.setup()
    sdkMocks.formData = {
      token: 'tok-2',
      payment_method_id: 'visa',
      installments: 1,
    }
    mockedCrearPago.mockResolvedValue(approvedPago)
    renderPanel()

    await actor.click(screen.getByRole('button', { name: 'brick-submit' }))

    await waitFor(() => expect(mockedCrearPago).toHaveBeenCalledTimes(1))
    expect(mockedCrearPago).toHaveBeenCalledWith({
      pedido_id: 15,
      card_token: 'tok-2',
      payment_method_id: 'visa',
      installments: 1,
    })
  })

  it('shows a processing state while the creation request is pending', async () => {
    const actor = userEvent.setup()
    let resolvePayment: (value: PagoResponse) => void = () => undefined
    mockedCrearPago.mockImplementation(
      () =>
        new Promise<PagoResponse>((resolve) => {
          resolvePayment = resolve
        }),
    )
    const { container } = renderPanel()

    await actor.click(screen.getByRole('button', { name: 'brick-submit' }))

    expect(await screen.findByText('Procesando pago...')).toBeInTheDocument()
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull()

    resolvePayment(approvedPago)
    await waitFor(() => expect(screen.queryByText('Procesando pago...')).not.toBeInTheDocument())
  })

  it('shows an API error alert when creation fails', async () => {
    const actor = userEvent.setup()
    mockedCrearPago.mockRejectedValue(
      new ApiError({
        status: 502,
        type: 'urn:foodstore:error:bad-gateway',
        title: 'Bad Gateway',
      }),
    )
    renderPanel()

    await actor.click(screen.getByRole('button', { name: 'brick-submit' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'El servicio no está disponible temporalmente',
    )
  })

  it('shows brick error and ready states', async () => {
    const actor = userEvent.setup()
    renderPanel()

    await actor.click(screen.getByRole('button', { name: 'brick-ready' }))
    await waitFor(() =>
      expect(screen.queryByText('Cargando formulario de pago...')).not.toBeInTheDocument(),
    )

    await actor.click(screen.getByRole('button', { name: 'brick-error' }))
    expect(screen.getByRole('alert')).toHaveTextContent(
      'No se pudo cargar el formulario de pago de MercadoPago.',
    )
  })

  it('forwards payment_type_id from the brick when valid', async () => {
    const actor = userEvent.setup()
    sdkMocks.formData = {
      token: 'tok-debit',
      payment_method_id: 'debvisa',
      payment_type_id: 'debit_card',
      installments: 1,
    }
    mockedCrearPago.mockResolvedValue(approvedPago)
    renderPanel()

    await actor.click(screen.getByRole('button', { name: 'brick-submit' }))

    await waitFor(() =>
      expect(mockedCrearPago).toHaveBeenCalledWith({
        pedido_id: 15,
        card_token: 'tok-debit',
        payment_method_id: 'debvisa',
        payment_type_id: 'debit_card',
        installments: 1,
      }),
    )
  })

  it('initializes the SDK once per public key under StrictMode and memoizes initialization', () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: 0 }, mutations: { retry: 0 } },
    })
    const { rerender } = render(
      <StrictMode>
        <QueryClientProvider client={queryClient}>
          <CardPaymentPanel pedidoId={15} monto={2550} />
        </QueryClientProvider>
      </StrictMode>,
    )

    expect(sdkMocks.initMercadoPago).toHaveBeenCalledTimes(1)

    rerender(
      <StrictMode>
        <QueryClientProvider client={queryClient}>
          <CardPaymentPanel pedidoId={16} monto={2550} />
        </QueryClientProvider>
      </StrictMode>,
    )

    expect(sdkMocks.initMercadoPago).toHaveBeenCalledTimes(1)
    expect(sdkMocks.initializationRefs.length).toBeGreaterThanOrEqual(2)
    expect(sdkMocks.initializationRefs[0]).toBe(
      sdkMocks.initializationRefs[sdkMocks.initializationRefs.length - 1],
    )
  })

  it('shows sandbox test-card hint when public key starts with TEST-', () => {
    renderPanel()
    expect(screen.getByText(/Modo Sandbox:/)).toBeInTheDocument()
  })

  it('shows sandbox hint for APP_USR- key when VITE_MERCADOPAGO_SANDBOX=true', () => {
    envMocks.getMpPublicKey.mockReturnValue('APP_USR-test-account-key')
    vi.stubEnv('VITE_MERCADOPAGO_SANDBOX', 'true')
    renderPanel()
    expect(screen.getByText(/Modo Sandbox:/)).toBeInTheDocument()
  })

  it('hides sandbox hint when VITE_MERCADOPAGO_SANDBOX=false even with TEST- key', () => {
    envMocks.getMpPublicKey.mockReturnValue('TEST-public-key')
    vi.stubEnv('VITE_MERCADOPAGO_SANDBOX', 'false')
    renderPanel()
    expect(screen.queryByText(/Modo Sandbox:/)).not.toBeInTheDocument()
  })

  it('blocks submit client-side when token or document format is invalid', async () => {
    const actor = userEvent.setup()
    sdkMocks.formData = {
      token: '   ',
      payment_method_id: 'visa',
      installments: 1,
    }
    renderPanel()

    await actor.click(screen.getByRole('button', { name: 'brick-submit' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos tokenizar tu tarjeta')
    expect(mockedCrearPago).not.toHaveBeenCalled()

    sdkMocks.formData = {
      token: 'tok-valid',
      payment_method_id: 'visa',
      installments: 1,
      payer: { identification: { type: 'DNI', number: '12AB' } },
    }
    await actor.click(screen.getByRole('button', { name: 'brick-submit' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('El número de documento')
    expect(mockedCrearPago).not.toHaveBeenCalled()
  })

  it('shows a Spanish validation message on non_critical brick errors', async () => {
    const actor = userEvent.setup()
    renderPanel()

    await actor.click(screen.getByRole('button', { name: 'brick-validation-error' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Revisá los datos ingresados de la tarjeta')
  })
})
