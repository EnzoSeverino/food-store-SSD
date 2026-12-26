import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import type { ValidacionPedidoResponse } from '@/shared/api'
import type { CartItem } from '@/shared/stores/cart-store'

import { PriceDriftNotice } from './PriceDriftNotice'
import { SummaryStep, type SummaryStepProps } from './SummaryStep'
import { ValidationProblems } from './ValidationProblems'

const address = {
  id: 2,
  calle: 'Av. Siempre Viva',
  numero: '742',
  piso_departamento: '2B',
  ciudad: 'Springfield',
  codigo_postal: '1234',
  es_principal: true,
}

const items: CartItem[] = [
  {
    productoId: 10,
    producto: { id: 10, nombre: 'Milanesa', precio: 1250 },
    cantidad: 2,
    personalizacion: { exclusiones: [5], nota: 'Sin cebolla' },
  },
  {
    productoId: 11,
    producto: { id: 11, nombre: 'Papas', precio: 500 },
    cantidad: 1,
    personalizacion: null,
  },
]

const valid: ValidacionPedidoResponse = {
  valido: true,
  cambios_precio: [],
  problemas: [],
  subtotal: 3000,
  costo_envio: 50,
  total: 3050,
}

function renderSummary(overrides: Partial<SummaryStepProps> = {}) {
  const props: SummaryStepProps = {
    address,
    formaPago: 'MERCADOPAGO',
    items,
    notas: '',
    onNotasChange: vi.fn(),
    validation: valid,
    isValidating: false,
    isCreating: false,
    errorMessage: null,
    onBack: vi.fn(),
    onConfirm: vi.fn(),
    onRemoveProduct: vi.fn(),
    onAcceptPriceChanges: vi.fn(),
    onReturnToCart: vi.fn(),
    ...overrides,
  }

  return { ...render(<SummaryStep {...props} />), props }
}

describe('SummaryStep', () => {
  it('renders address, payment method, items and totals from validation', () => {
    renderSummary()

    expect(screen.getByRole('heading', { name: 'Resumen del pedido' })).toBeInTheDocument()
    expect(screen.getByText(/Av. Siempre Viva 742, 2B/)).toBeInTheDocument()
    expect(screen.getByText('MercadoPago')).toBeInTheDocument()
    expect(screen.getByText('Milanesa')).toBeInTheDocument()
    expect(screen.getByText('Cantidad: 2 × $ 1.250,00')).toBeInTheDocument()
    expect(screen.getByText('Exclusiones: 5')).toBeInTheDocument()
    expect(screen.getByText('Nota: Sin cebolla')).toBeInTheDocument()
    expect(screen.getByText('Papas')).toBeInTheDocument()
    expect(screen.getByText((_, el) => el?.textContent === 'Subtotal').closest('div')).toHaveTextContent(
      '$ 3.000,00',
    )
    expect(screen.getByText((_, el) => el?.textContent === 'Total').closest('div')).toHaveTextContent(
      '$ 3.050,00',
    )
    expect(screen.getByRole('button', { name: 'Confirmar pedido' })).toBeEnabled()
  })

  it('renders readable exclusion names when available on cart items', () => {
    renderSummary({
      items: [
        {
          ...items[0],
          personalizacion: {
            exclusiones: [5],
            exclusionesNombres: { 5: 'Cebolla' },
            nota: 'Sin cebolla',
          },
        },
      ],
    })

    expect(screen.getByText('Exclusiones: Cebolla')).toBeInTheDocument()
    expect(screen.queryByText('Exclusiones: 5')).not.toBeInTheDocument()
  })

  it('disables confirmation until validation is valid', () => {
    renderSummary({
      validation: {
        ...valid,
        valido: false,
        problemas: [
          {
            producto_id: 10,
            nombre: 'Milanesa',
            codigo: 'stock_insuficiente',
            cantidad_solicitada: 2,
            stock_disponible: 1,
          },
        ],
      },
    })

    expect(screen.getByText('Solo queda 1 unidad disponible.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confirmar pedido' })).toBeDisabled()
  })

  it('shows an error and keeps confirmation disabled while validation is pending', () => {
    renderSummary({ validation: null, isValidating: true, errorMessage: 'Falló la validación' })

    expect(screen.getByText('Validando pedido...')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Falló la validación')
    expect(screen.getByRole('button', { name: 'Confirmar pedido' })).toBeDisabled()
  })

  it('wires notes, back and confirm callbacks', async () => {
    const actor = userEvent.setup()
    const onNotasChange = vi.fn()
    const onBack = vi.fn()
    const onConfirm = vi.fn()
    renderSummary({ notas: 'Hola', onNotasChange, onBack, onConfirm })

    await actor.type(screen.getByLabelText('Notas del pedido (opcional)'), '!')
    expect(onNotasChange).toHaveBeenCalledWith('Hola!')

    await actor.click(screen.getByRole('button', { name: 'Volver' }))
    expect(onBack).toHaveBeenCalledTimes(1)

    await actor.click(screen.getByRole('button', { name: 'Confirmar pedido' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })
})

describe('ValidationProblems', () => {
  it('shows remaining stock and removal action', async () => {
    const actor = userEvent.setup()
    const onRemoveProduct = vi.fn()
    render(
      <ValidationProblems
        problemas={[
          {
            producto_id: 10,
            nombre: 'Empanada',
            codigo: 'stock_insuficiente',
            cantidad_solicitada: 3,
            stock_disponible: 2,
          },
        ]}
        onRemoveProduct={onRemoveProduct}
      />,
    )

    expect(screen.getByText('Empanada')).toBeInTheDocument()
    expect(screen.getByText('Solo quedan 2 unidades disponibles.')).toBeInTheDocument()
    await actor.click(screen.getByRole('button', { name: 'Quitar del carrito' }))
    expect(onRemoveProduct).toHaveBeenCalledWith(10)
  })

  it('renders messages for unavailable, deleted and missing products', () => {
    render(
      <ValidationProblems
        problemas={[
          {
            producto_id: 1,
            nombre: 'Oculto',
            codigo: 'no_disponible',
            cantidad_solicitada: 1,
            stock_disponible: 5,
          },
          {
            producto_id: 2,
            nombre: 'Borrado',
            codigo: 'eliminado',
            cantidad_solicitada: 1,
            stock_disponible: null,
          },
          {
            producto_id: 3,
            nombre: null,
            codigo: 'no_encontrado',
            cantidad_solicitada: 1,
            stock_disponible: null,
          },
        ]}
        onRemoveProduct={vi.fn()}
      />,
    )

    expect(screen.getByText('Este producto no está disponible.')).toBeInTheDocument()
    expect(screen.getByText('Este producto ya no está publicado.')).toBeInTheDocument()
    expect(screen.getByText('Producto no encontrado')).toBeInTheDocument()
    expect(screen.getByText('Este producto ya no existe en el catálogo.')).toBeInTheDocument()
  })
})

describe('PriceDriftNotice', () => {
  it('shows old and new prices and wires accept/return actions', async () => {
    const actor = userEvent.setup()
    const onAccept = vi.fn()
    const onReturnToCart = vi.fn()
    render(
      <PriceDriftNotice
        cambios={[
          { producto_id: 10, nombre: 'Milanesa', precio_carrito: 1000, precio_actual: 1200 },
        ]}
        onAccept={onAccept}
        onReturnToCart={onReturnToCart}
      />,
    )

    const listItem = screen.getByRole('listitem')
    expect(within(listItem).getByText('Milanesa')).toBeInTheDocument()
    expect(within(listItem).getByText(/\$ 1\.000,00/)).toBeInTheDocument()
    expect(within(listItem).getByText(/\$ 1\.200,00/)).toBeInTheDocument()

    await actor.click(screen.getByRole('button', { name: 'Aceptar nuevos precios' }))
    expect(onAccept).toHaveBeenCalledTimes(1)

    await actor.click(screen.getByRole('button', { name: 'Volver al carrito' }))
    expect(onReturnToCart).toHaveBeenCalledTimes(1)
  })
})
