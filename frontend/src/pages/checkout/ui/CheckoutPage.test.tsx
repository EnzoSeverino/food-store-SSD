import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { routes } from '@/app/router'
import { CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY } from '@/features/checkout'
import {
  ApiError,
  crearPedido,
  getMyAddresses,
  getPedido,
  getPedidos,
  getPublicConfiguracion,
  validarPedido,
  type PedidoCreateResponse,
  type PedidoDetailResponse,
  type ValidacionPedidoResponse,
} from '@/shared/api'
import { useAuthStore, type Role } from '@/shared/stores/auth-store'
import { useCartStore } from '@/shared/stores/cart-store'
import { resetStores } from '@/test/reset-stores'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()

  return {
    ...actual,
    getMyAddresses: vi.fn(),
    validarPedido: vi.fn(),
    crearPedido: vi.fn(),
    getPedido: vi.fn(),
    getPedidos: vi.fn(),
    getPublicConfiguracion: vi.fn(),
  }
})

const mockedGetMyAddresses = vi.mocked(getMyAddresses)
const mockedValidarPedido = vi.mocked(validarPedido)
const mockedCrearPedido = vi.mocked(crearPedido)
const mockedGetPedido = vi.mocked(getPedido)
const mockedGetPedidos = vi.mocked(getPedidos)
const mockedGetPublicConfiguracion = vi.mocked(getPublicConfiguracion)

const addresses = [
  {
    id: 2,
    calle: 'Av. Siempre Viva',
    numero: '742',
    piso_departamento: '2B',
    ciudad: 'Springfield',
    codigo_postal: '1234',
    es_principal: true,
  },
  {
    id: 3,
    calle: 'Calle Secundaria',
    numero: '100',
    piso_departamento: null,
    ciudad: 'Ciudad',
    codigo_postal: '1111',
    es_principal: false,
  },
]

const burger = { id: 1, nombre: 'Hamburguesa', precio: 12.5 }
const fries = { id: 2, nombre: 'Papas', precio: 5 }

const validResponse: ValidacionPedidoResponse = {
  valido: true,
  cambios_precio: [],
  problemas: [],
  subtotal: 25,
  costo_envio: 50,
  total: 75,
}

const createdOrder: PedidoCreateResponse = {
  id: 42,
  estado_codigo: 'PENDIENTE',
  forma_pago_codigo: 'MERCADOPAGO',
  subtotal: 25,
  costo_envio: 50,
  total: 75,
  notas: 'Tocar timbre',
  direccion_snapshot: {
    direccion_id: 2,
    calle: 'Av. Siempre Viva',
    numero: '742',
    piso_departamento: '2B',
    ciudad: 'Springfield',
    codigo_postal: '1234',
  },
  items: [
    {
      producto_id: 1,
      nombre_snapshot: 'Hamburguesa',
      precio_snapshot: 12.5,
      cantidad: 2,
      personalizacion: [],
      nota: null,
      subtotal: 25,
    },
  ],
  created_at: '2026-12-21T12:00:00Z',
}

const orderDetail: PedidoDetailResponse = {
  id: 42,
  estado_codigo: 'CONFIRMADO',
  forma_pago_codigo: 'EFECTIVO',
  subtotal: 25,
  costo_envio: 50,
  total: 75,
  pago: null,
  notas: 'Tocar timbre',
  direccion_snapshot: {
    direccion_id: 2,
    calle: 'Av. Siempre Viva',
    numero: '742',
    piso_departamento: '2B',
    ciudad: 'Springfield',
    codigo_postal: '1234',
  },
  cliente: { id: 7, nombre: 'Ada', apellido: 'Lovelace', email: 'ada@foodstore.test' },
  items: [
    {
      producto_id: 1,
      nombre_snapshot: 'Hamburguesa',
      precio_snapshot: 12.5,
      cantidad: 2,
      personalizacion: [5],
      exclusiones: [{ ingrediente_id: 5, nombre: 'Cebolla' }],
      nota: null,
      subtotal: 25,
    },
  ],
  historial: [],
  created_at: '2026-12-21T12:00:00Z',
  updated_at: '2026-12-21T12:05:00Z',
}

function renderAt(path = '/checkout') {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: 0 }, queries: { retry: 0 } },
  })

  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )

  return router
}

function signInWith(roles: Role[]) {
  useAuthStore
    .getState()
    .login(
      { accessToken: 'access-1' },
      { id: 7, nombre: 'Ada', email: 'ada@foodstore.test', roles },
    )
}

async function goToSummary(actor: ReturnType<typeof userEvent.setup>) {
  await screen.findByText(/Av\. Siempre Viva 742/)
  await waitFor(() => expect(screen.getByRole('button', { name: 'Continuar' })).toBeEnabled())
  await actor.click(screen.getByRole('button', { name: 'Continuar' }))

  expect(await screen.findByRole('heading', { name: 'Forma de pago' })).toBeInTheDocument()
  await actor.click(screen.getByRole('button', { name: 'Continuar' }))

  expect(await screen.findByRole('heading', { name: 'Resumen del pedido' })).toBeInTheDocument()
}

beforeEach(() => {
  resetStores()
  vi.clearAllMocks()
  mockedGetMyAddresses.mockResolvedValue(addresses)
  mockedValidarPedido.mockResolvedValue(validResponse)
  mockedCrearPedido.mockResolvedValue(createdOrder)
  mockedGetPedidos.mockResolvedValue({ items: [], total: 0, skip: 0, limit: 10 })
  mockedGetPedido.mockReset()
  mockedGetPedido.mockResolvedValue(orderDetail)
  mockedGetPublicConfiguracion.mockResolvedValue({
    costo_envio: 0,
    horario_atencion: '',
    mensaje_sistema: '',
    zona_entrega: '',
  })
})

describe('Checkout route guards and empty state', () => {
  it('redirects guests to login', async () => {
    const router = renderAt('/checkout')

    expect(await screen.findByRole('heading', { name: /Iniciar sesi/ })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/login')
  })

  it('denies roles other than CLIENT or ADMIN', async () => {
    signInWith(['STOCK'])
    renderAt('/checkout')

    expect(await screen.findByRole('heading', { name: 'Acceso denegado' })).toBeInTheDocument()
  })

  it.each(['CLIENT', 'ADMIN'] as const)('allows %s to open checkout', async (role) => {
    signInWith([role])
    renderAt('/checkout')

    expect(await screen.findByRole('heading', { name: 'Finalizar compra' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Acceso denegado' })).not.toBeInTheDocument()
  })

  it('shows the empty cart state with a catalog link and no steps', async () => {
    signInWith(['CLIENT'])
    renderAt('/checkout')

    expect(await screen.findByRole('heading', { name: 'Finalizar compra' })).toBeInTheDocument()
    expect(screen.getByText('Tu carrito está vacío.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ir al catálogo' })).toHaveAttribute('href', '/')
    expect(screen.queryByRole('heading', { name: 'Dirección de entrega' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Confirmar pedido' })).not.toBeInTheDocument()
  })
})

describe('Checkout wizard flow', () => {
  it('walks address, payment and summary steps and validates the cart', async () => {
    const actor = userEvent.setup()
    useCartStore.getState().addItem(burger, 2)
    signInWith(['CLIENT'])
    renderAt('/checkout')

    await screen.findByText(/Av\. Siempre Viva 742/)
    expect(screen.getByRole('heading', { name: 'Dirección de entrega' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /Av\. Siempre Viva 742/ })).toBeChecked()
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeEnabled()
    await actor.click(screen.getByRole('button', { name: 'Continuar' }))

    expect(await screen.findByRole('heading', { name: 'Forma de pago' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'MercadoPago' })).toBeChecked()
    await actor.click(screen.getByRole('radio', { name: 'Efectivo' }))
    await actor.click(screen.getByRole('button', { name: 'Continuar' }))

    expect(await screen.findByRole('heading', { name: 'Resumen del pedido' })).toBeInTheDocument()
    await waitFor(() => expect(mockedValidarPedido).toHaveBeenCalledTimes(1))
    expect(mockedValidarPedido).toHaveBeenCalledWith({
      items: [{ producto_id: 1, cantidad: 2, exclusiones: [], precio_unitario: 12.5 }],
    })
    expect(screen.getByText(/Av\. Siempre Viva 742, 2B/)).toBeInTheDocument()
    expect(screen.getByText('Efectivo')).toBeInTheDocument()
    expect(screen.getByText('Cantidad: 2 × $ 12,50')).toBeInTheDocument()
    expect(await screen.findByText('$ 75,00')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confirmar pedido' })).toBeEnabled()
    expect(useCartStore.getState().items).toHaveLength(1)
  })

  it('clears the cart only on success and shows the confirmation screen', async () => {
    const actor = userEvent.setup()
    useCartStore.getState().addItem(burger, 2)
    signInWith(['CLIENT'])
    renderAt('/checkout')

    await goToSummary(actor)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Confirmar pedido' })).toBeEnabled(),
    )
    await actor.type(screen.getByLabelText('Notas del pedido (opcional)'), 'Tocar timbre')
    await actor.click(screen.getByRole('button', { name: 'Confirmar pedido' }))

    expect(await screen.findByRole('heading', { name: 'Pedido confirmado' })).toBeInTheDocument()
    expect(mockedCrearPedido).toHaveBeenCalledWith({
      direccion_id: 2,
      forma_pago_codigo: 'MERCADOPAGO',
      notas: 'Tocar timbre',
      items: [{ producto_id: 1, cantidad: 2, exclusiones: [], precio_unitario: 12.5 }],
    })
    expect(useCartStore.getState().items).toEqual([])
    expect(sessionStorage.getItem(CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY)).toBe(
      JSON.stringify({ pedidoId: 42, userId: 7 }),
    )
    expect(screen.getByText('Pedido #42')).toBeInTheDocument()
    expect(screen.getByText('PENDIENTE - Esperando pago')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ir a pagar' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ver detalle del pedido' })).toBeInTheDocument()
  })

  it('persists the order id and rehydrates the confirmation from detail after reload', async () => {
    const actor = userEvent.setup()
    useCartStore.getState().addItem(burger, 2)
    signInWith(['CLIENT'])
    renderAt('/checkout')

    await goToSummary(actor)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Confirmar pedido' })).toBeEnabled(),
    )
    await actor.click(screen.getByRole('button', { name: 'Confirmar pedido' }))
    await screen.findByRole('heading', { name: 'Pedido confirmado' })
    expect(sessionStorage.getItem(CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY)).toBe(
      JSON.stringify({ pedidoId: 42, userId: 7 }),
    )

    cleanup()

    renderAt('/checkout')

    expect(await screen.findByRole('heading', { name: 'Pedido confirmado' })).toBeInTheDocument()
    expect(mockedGetPedido).toHaveBeenCalledWith(42, { signal: expect.any(AbortSignal) })
    expect(screen.getByText('Pedido #42')).toBeInTheDocument()
    expect(screen.getByText('Confirmado')).toBeInTheDocument()
    expect(screen.queryByText('PENDIENTE - Esperando pago')).not.toBeInTheDocument()
    expect(screen.getByText('Hamburguesa')).toBeInTheDocument()
    expect(screen.getByText('Exclusiones: Cebolla')).toBeInTheDocument()
    expect(screen.getByText(/Av\. Siempre Viva 742, 2B/)).toBeInTheDocument()
    expect(screen.getByText('Efectivo')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ir a pagar' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ver detalle del pedido' })).toBeInTheDocument()
  })

  it('shows a loading state while rehydrating the confirmation', async () => {
    sessionStorage.setItem(
      CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY,
      JSON.stringify({ pedidoId: 42, userId: 7 }),
    )
    let resolveDetail: (value: PedidoDetailResponse) => void = () => undefined
    mockedGetPedido.mockImplementationOnce(
      () =>
        new Promise<PedidoDetailResponse>((resolve) => {
          resolveDetail = resolve
        }),
    )
    signInWith(['CLIENT'])
    renderAt('/checkout')

    expect(await screen.findByText('Cargando pedido...')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Pedido confirmado' })).not.toBeInTheDocument()

    resolveDetail(orderDetail)
    expect(await screen.findByRole('heading', { name: 'Pedido confirmado' })).toBeInTheDocument()
  })

  it('clears an old persisted id when starting a new checkout with cart items', async () => {
    sessionStorage.setItem(
      CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY,
      JSON.stringify({ pedidoId: 99, userId: 7 }),
    )
    useCartStore.getState().addItem(burger, 2)
    signInWith(['CLIENT'])
    renderAt('/checkout')

    expect(await screen.findByRole('heading', { name: 'Dirección de entrega' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Pedido confirmado' })).not.toBeInTheDocument()
    await waitFor(() =>
      expect(sessionStorage.getItem(CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY)).toBeNull(),
    )
    expect(mockedGetPedido).not.toHaveBeenCalled()
  })

  it('discards a confirmation order id saved by a different user', async () => {
    sessionStorage.setItem(
      CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY,
      JSON.stringify({ pedidoId: 42, userId: 999 }),
    )
    signInWith(['CLIENT'])
    renderAt('/checkout')

    expect(await screen.findByText('Tu carrito está vacío.')).toBeInTheDocument()
    expect(mockedGetPedido).not.toHaveBeenCalled()
    expect(sessionStorage.getItem(CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY)).toBeNull()
  })

  it('falls back to the empty checkout state when rehydrated detail fails', async () => {
    sessionStorage.setItem(
      CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY,
      JSON.stringify({ pedidoId: 42, userId: 7 }),
    )
    mockedGetPedido.mockRejectedValue(
      new ApiError({
        status: 404,
        type: 'urn:foodstore:error:not-found',
        title: 'Not Found',
      }),
    )
    signInWith(['CLIENT'])
    renderAt('/checkout')

    expect(await screen.findByRole('alert')).toHaveTextContent('Recurso no encontrado')
    expect(screen.getByText('Tu carrito está vacío.')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Pedido confirmado' })).not.toBeInTheDocument()
    expect(mockedGetPedido).toHaveBeenCalledWith(42, { signal: expect.any(AbortSignal) })
    await waitFor(() =>
      expect(sessionStorage.getItem(CHECKOUT_CONFIRMATION_PEDIDO_ID_KEY)).toBeNull(),
    )
  })

  it('keeps the cart and revalidates when creation fails with 409', async () => {
    const actor = userEvent.setup()
    useCartStore.getState().addItem(burger, 2)
    mockedCrearPedido.mockRejectedValueOnce(
      new ApiError({
        status: 409,
        type: 'urn:foodstore:error:conflict',
        title: 'Conflict',
        detail: 'Insufficient stock for "Hamburguesa": requested 2, available 1.',
      }),
    )
    signInWith(['CLIENT'])
    renderAt('/checkout')

    await goToSummary(actor)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Confirmar pedido' })).toBeEnabled(),
    )
    await actor.click(screen.getByRole('button', { name: 'Confirmar pedido' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Insufficient stock for "Hamburguesa"',
    )
    await waitFor(() => expect(mockedValidarPedido).toHaveBeenCalledTimes(2))
    expect(useCartStore.getState().items).toHaveLength(1)
    expect(screen.queryByRole('heading', { name: 'Pedido confirmado' })).not.toBeInTheDocument()
  })

  it('starts payment from the confirmation actions', async () => {
    const actor = userEvent.setup()
    useCartStore.getState().addItem(burger, 2)
    signInWith(['CLIENT'])
    const router = renderAt('/checkout')

    await goToSummary(actor)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Confirmar pedido' })).toBeEnabled(),
    )
    await actor.click(screen.getByRole('button', { name: 'Confirmar pedido' }))
    await screen.findByRole('heading', { name: 'Pedido confirmado' })

    await actor.click(screen.getByRole('button', { name: 'Ir a pagar' }))

    expect(await screen.findByRole('heading', { name: 'Pagar pedido #42' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/pagar/42')
  })

  it('navigates to the real order detail page from the confirmation', async () => {
    const actor = userEvent.setup()
    useCartStore.getState().addItem(burger, 2)
    signInWith(['CLIENT'])
    const router = renderAt('/checkout')

    await goToSummary(actor)
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Confirmar pedido' })).toBeEnabled(),
    )
    await actor.click(screen.getByRole('button', { name: 'Confirmar pedido' }))
    await screen.findByRole('heading', { name: 'Pedido confirmado' })

    await actor.click(screen.getByRole('button', { name: 'Ver detalle del pedido' }))

    expect(await screen.findByRole('heading', { name: 'Pedido #42' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/pedidos/42')
    expect(mockedGetPedido).toHaveBeenCalledWith(42, { signal: expect.any(AbortSignal) })
    expect(
      screen.queryByText('El detalle del pedido llega con su feature.'),
    ).not.toBeInTheDocument()
  })
})

describe('Checkout validation problems and price drift', () => {
  it('removes a blocked product from the cart and revalidates the remaining lines', async () => {
    const actor = userEvent.setup()
    useCartStore.getState().addItem(burger, 2)
    useCartStore.getState().addItem(fries, 1)
    mockedValidarPedido
      .mockResolvedValueOnce({
        valido: false,
        cambios_precio: [],
        problemas: [
          {
            producto_id: 1,
            nombre: 'Hamburguesa',
            codigo: 'stock_insuficiente',
            cantidad_solicitada: 2,
            stock_disponible: 1,
          },
        ],
        subtotal: 10,
        costo_envio: 50,
        total: 60,
      })
      .mockResolvedValueOnce({
        valido: true,
        cambios_precio: [],
        problemas: [],
        subtotal: 5,
        costo_envio: 50,
        total: 55,
      })
    signInWith(['CLIENT'])
    renderAt('/checkout')

    await goToSummary(actor)
    expect(await screen.findByText('Solo queda 1 unidad disponible.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confirmar pedido' })).toBeDisabled()

    await actor.click(screen.getByRole('button', { name: 'Quitar del carrito' }))

    await waitFor(() => expect(mockedValidarPedido).toHaveBeenCalledTimes(2))
    expect(mockedValidarPedido).toHaveBeenLastCalledWith({
      items: [{ producto_id: 2, cantidad: 1, exclusiones: [], precio_unitario: 5 }],
    })
    expect(useCartStore.getState().items.map((item) => item.productoId)).toEqual([2])
    expect(await screen.findByText('$ 55,00')).toBeInTheDocument()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Confirmar pedido' })).toBeEnabled(),
    )
  })

  it('shows the empty cart state when removing the only blocked product empties the cart', async () => {
    const actor = userEvent.setup()
    useCartStore.getState().addItem(burger, 2)
    mockedValidarPedido.mockResolvedValueOnce({
      valido: false,
      cambios_precio: [],
      problemas: [
        {
          producto_id: 1,
          nombre: 'Hamburguesa',
          codigo: 'no_disponible',
          cantidad_solicitada: 2,
          stock_disponible: 5,
        },
      ],
      subtotal: 25,
      costo_envio: 50,
      total: 75,
    })
    signInWith(['CLIENT'])
    renderAt('/checkout')

    await goToSummary(actor)
    await screen.findByText('Este producto no está disponible.')
    await actor.click(screen.getByRole('button', { name: 'Quitar del carrito' }))

    expect(await screen.findByText('Tu carrito está vacío.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ir al catálogo' })).toHaveAttribute('href', '/')
  })

  it('accepts new prices, updates every affected cart line and revalidates', async () => {
    const actor = userEvent.setup()
    useCartStore.getState().addItem(burger, 1)
    useCartStore.getState().addItem(burger, 2, { exclusiones: [5] })
    mockedValidarPedido
      .mockResolvedValueOnce({
        valido: false,
        cambios_precio: [
          { producto_id: 1, nombre: 'Hamburguesa', precio_carrito: 12.5, precio_actual: 15 },
        ],
        problemas: [],
        subtotal: 45,
        costo_envio: 50,
        total: 95,
      })
      .mockResolvedValueOnce({
        valido: true,
        cambios_precio: [],
        problemas: [],
        subtotal: 45,
        costo_envio: 50,
        total: 95,
      })
    signInWith(['CLIENT'])
    renderAt('/checkout')

    await goToSummary(actor)
    expect(await screen.findByText('Cambios de precio')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confirmar pedido' })).toBeDisabled()

    await actor.click(screen.getByRole('button', { name: 'Aceptar nuevos precios' }))

    await waitFor(() => expect(mockedValidarPedido).toHaveBeenCalledTimes(2))
    expect(mockedValidarPedido).toHaveBeenLastCalledWith({
      items: [
        { producto_id: 1, cantidad: 1, exclusiones: [], precio_unitario: 15 },
        { producto_id: 1, cantidad: 2, exclusiones: [5], precio_unitario: 15 },
      ],
    })
    const items = useCartStore.getState().items
    expect(items).toHaveLength(2)
    expect(items.every((item) => item.producto.precio === 15)).toBe(true)
    expect(items[0].cantidad).toBe(1)
    expect(items[1].cantidad).toBe(2)
    expect(items[1].personalizacion).toEqual({ exclusiones: [5] })
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Confirmar pedido' })).toBeEnabled(),
    )
  })

  it('returns to the cart without changing prices or creating an order', async () => {
    const actor = userEvent.setup()
    useCartStore.getState().addItem(burger, 2)
    mockedValidarPedido.mockResolvedValueOnce({
      valido: false,
      cambios_precio: [
        { producto_id: 1, nombre: 'Hamburguesa', precio_carrito: 12.5, precio_actual: 15 },
      ],
      problemas: [],
      subtotal: 30,
      costo_envio: 50,
      total: 80,
    })
    signInWith(['CLIENT'])
    const router = renderAt('/checkout')

    await goToSummary(actor)
    await screen.findByText('Cambios de precio')
    await actor.click(screen.getByRole('button', { name: 'Volver al carrito' }))

    expect(await screen.findByRole('heading', { name: 'Mi Carrito' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/carrito')
    expect(useCartStore.getState().items[0].producto.precio).toBe(12.5)
    expect(mockedCrearPedido).not.toHaveBeenCalled()
  })
})

describe('Checkout public configuration horario_atencion', () => {
  it('shows horario_atencion in the summary when non-empty', async () => {
    const actor = userEvent.setup()
    mockedGetPublicConfiguracion.mockResolvedValue({
      costo_envio: 50,
      horario_atencion: 'Lunes a domingo 11:00 a 23:30',
      mensaje_sistema: '',
      zona_entrega: '',
    })
    useCartStore.getState().addItem(burger, 1)
    signInWith(['CLIENT'])
    renderAt('/checkout')

    await goToSummary(actor)

    expect(await screen.findByText('Horario de atención')).toBeInTheDocument()
    expect(screen.getByText('Lunes a domingo 11:00 a 23:30')).toBeInTheDocument()
  })

  it('hides the horario_atencion block when empty or whitespace', async () => {
    const actor = userEvent.setup()
    mockedGetPublicConfiguracion.mockResolvedValue({
      costo_envio: 50,
      horario_atencion: '   ',
      mensaje_sistema: '',
      zona_entrega: '',
    })
    useCartStore.getState().addItem(burger, 1)
    signInWith(['CLIENT'])
    renderAt('/checkout')

    await goToSummary(actor)

    expect(screen.queryByText('Horario de atención')).not.toBeInTheDocument()
  })

  it('continues checkout cleanly if public configuration fails', async () => {
    const actor = userEvent.setup()
    mockedGetPublicConfiguracion.mockRejectedValue(new Error('offline'))
    useCartStore.getState().addItem(burger, 1)
    signInWith(['CLIENT'])
    renderAt('/checkout')

    await goToSummary(actor)

    expect(screen.queryByText('Horario de atención')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Confirmar pedido' })).toBeEnabled(),
    )
  })
})
