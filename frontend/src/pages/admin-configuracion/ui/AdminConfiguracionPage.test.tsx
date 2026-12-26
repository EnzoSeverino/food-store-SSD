import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { DECIMAL_ERROR_MESSAGE } from '@/features/system-config'
import {
  ApiError,
  getConfiguracion,
  updateConfiguracion,
  type ConfiguracionItem,
  type ConfiguracionResponse,
} from '@/shared/api'

import { AdminConfiguracionPage, CONFIG_SAVED_MESSAGE } from './AdminConfiguracionPage'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()
  return {
    ...actual,
    getConfiguracion: vi.fn(),
    updateConfiguracion: vi.fn(),
  }
})

const mockedGetConfiguracion = vi.mocked(getConfiguracion)
const mockedUpdateConfiguracion = vi.mocked(updateConfiguracion)

function baseItems(): ConfiguracionItem[] {
  return [
    {
      clave: 'costo_envio',
      valor: '50.00',
      tipo: 'decimal',
      actualizado_por_id: null,
      actualizado_por: null,
      actualizado_en: null,
    },
    {
      clave: 'horario_atencion',
      valor: 'Lunes a domingo de 09:00 a 23:00',
      tipo: 'texto',
      actualizado_por_id: null,
      actualizado_por: null,
      actualizado_en: null,
    },
    {
      clave: 'mensaje_sistema',
      valor: 'Bienvenido a Food Store',
      tipo: 'texto',
      actualizado_por_id: null,
      actualizado_por: null,
      actualizado_en: null,
    },
    {
      clave: 'zona_entrega',
      valor: 'Ciudad Autónoma de Buenos Aires',
      tipo: 'texto',
      actualizado_por_id: null,
      actualizado_por: null,
      actualizado_en: null,
    },
  ]
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: 0 }, mutations: { retry: 0 } },
  })

  const view = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <AdminConfiguracionPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )

  return { ...view, queryClient }
}

function apiError(status: number): ApiError {
  return new ApiError({
    status,
    type: `urn:foodstore:error:test-${status}`,
    title: 'Error',
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  mockedGetConfiguracion.mockResolvedValue({ items: baseItems() })
})

describe('AdminConfiguracionPage', () => {
  it('shows a loading status while the configuration is loading', () => {
    mockedGetConfiguracion.mockReturnValue(new Promise(() => {}))

    renderPage()

    const status = screen.getByRole('status')
    expect(status).toHaveTextContent('Cargando configuración...')
    expect(screen.getByRole('heading', { name: 'Configuración' })).toBeInTheDocument()
  })

  it('renders every key with its type-appropriate input, value and audit state', async () => {
    renderPage()

    const costoInput = await screen.findByLabelText('Costo de envío')
    const horarioInput = screen.getByLabelText('Horario de atención')
    const mensajeInput = screen.getByLabelText('Mensaje del sistema')
    const zonaInput = screen.getByLabelText('Zona de entrega')

    expect(costoInput).toHaveAttribute('type', 'number')
    expect(costoInput).toHaveAttribute('step', '0.01')
    expect(costoInput).toHaveValue(50)
    expect(horarioInput).toHaveAttribute('type', 'text')
    expect(horarioInput).toHaveValue('Lunes a domingo de 09:00 a 23:00')
    expect(mensajeInput).toHaveValue('Bienvenido a Food Store')
    expect(zonaInput).toHaveValue('Ciudad Autónoma de Buenos Aires')
    expect(screen.getAllByText('Sin actualizaciones')).toHaveLength(4)
    expect(screen.getByText('Costo que se suma al total de cada pedido.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled()
  })

  it('blocks invalid input client-side and sends no update request', async () => {
    const user = userEvent.setup()
    renderPage()

    const costoInput = await screen.findByLabelText('Costo de envío')
    await user.clear(costoInput)
    await user.type(costoInput, '-5')

    expect(await screen.findByText(DECIMAL_ERROR_MESSAGE)).toBeInTheDocument()
    expect(costoInput).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled()

    await user.type(costoInput, '{Enter}')
    expect(mockedUpdateConfiguracion).not.toHaveBeenCalled()
  })

  it('saves only changed keys with normalized values and shows the updated values and audit', async () => {
    const user = userEvent.setup()
    const updatedItems: ConfiguracionItem[] = baseItems().map((item) => {
      if (item.clave === 'costo_envio') {
        return {
          ...item,
          valor: '60.00',
          actualizado_por_id: 1,
          actualizado_por: 'Ada Lovelace',
          actualizado_en: '2026-12-24T12:30:00Z',
        }
      }
      if (item.clave === 'zona_entrega') {
        return {
          ...item,
          valor: 'Rosario',
          actualizado_por_id: 1,
          actualizado_por: 'Ada Lovelace',
          actualizado_en: '2026-12-24T12:30:00Z',
        }
      }
      return item
    })
    mockedUpdateConfiguracion.mockResolvedValue({ items: updatedItems })
    mockedGetConfiguracion
      .mockReset()
      .mockResolvedValueOnce({ items: baseItems() })
      .mockResolvedValue({ items: updatedItems })
    renderPage()

    const costoInput = await screen.findByLabelText('Costo de envío')
    const zonaInput = screen.getByLabelText('Zona de entrega')
    await user.clear(costoInput)
    await user.type(costoInput, '60')
    await user.clear(zonaInput)
    await user.type(zonaInput, '  Rosario  ')

    const saveButton = screen.getByRole('button', { name: 'Guardar cambios' })
    expect(saveButton).toBeEnabled()
    await user.click(saveButton)

    expect(mockedUpdateConfiguracion).toHaveBeenCalledWith({
      items: [
        { clave: 'costo_envio', valor: '60.00' },
        { clave: 'zona_entrega', valor: 'Rosario' },
      ],
    })

    expect(await screen.findByRole('status')).toHaveTextContent(CONFIG_SAVED_MESSAGE)
    await waitFor(() => expect(costoInput).toHaveValue(60))
    expect(zonaInput).toHaveValue('Rosario')
    expect(screen.getByText('Valor guardado: 60.00')).toBeInTheDocument()
    expect(screen.getByText('Valor guardado: Rosario')).toBeInTheDocument()
    expect(screen.getAllByText(/^Ada Lovelace · /)).toHaveLength(2)
    expect(screen.getAllByText('Sin actualizaciones')).toHaveLength(2)
    expect(saveButton).toBeDisabled()
  })

  it('shows a mapped alert when the configuration fails to load', async () => {
    mockedGetConfiguracion.mockRejectedValue(apiError(500))

    renderPage()

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Error interno, intentá de nuevo más tarde')
    expect(screen.queryByLabelText('Costo de envío')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Guardar cambios' })).not.toBeInTheDocument()
  })

  it('shows a mapped alert when saving fails and keeps the draft and persisted value', async () => {
    const user = userEvent.setup()
    mockedUpdateConfiguracion.mockRejectedValue(apiError(500))
    renderPage()

    const zonaInput = await screen.findByLabelText('Zona de entrega')
    await user.clear(zonaInput)
    await user.type(zonaInput, 'Rosario')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Error interno, intentá de nuevo más tarde')
    expect(zonaInput).toHaveValue('Rosario')
    expect(screen.getByText('Valor guardado: Ciudad Autónoma de Buenos Aires')).toBeInTheDocument()
    expect(screen.queryByText(CONFIG_SAVED_MESSAGE)).not.toBeInTheDocument()
  })

  it('shows server field validation errors next to the affected input', async () => {
    const user = userEvent.setup()
    mockedUpdateConfiguracion.mockRejectedValue(
      new ApiError({
        status: 400,
        type: 'urn:foodstore:error:validation',
        title: 'Bad Request',
        detail: 'Invalid configuration data.',
        errors: [
          {
            field: 'items.0.valor',
            message: 'Value must be a number between 0 and 99999999.99 with at most two decimals.',
          },
        ],
      }),
    )
    renderPage()

    const costoInput = await screen.findByLabelText('Costo de envío')
    await user.clear(costoInput)
    await user.type(costoInput, '60')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(
      await screen.findByText(
        'Value must be a number between 0 and 99999999.99 with at most two decimals.',
      ),
    ).toBeInTheDocument()
    expect(costoInput).toHaveAttribute('aria-invalid', 'true')
    expect(screen.queryByText(CONFIG_SAVED_MESSAGE)).not.toBeInTheDocument()
  })

  it('sends a normalized decimal payload without touching unchanged keys', async () => {
    const user = userEvent.setup()
    mockedUpdateConfiguracion.mockResolvedValue({
      items: baseItems().map((item) =>
        item.clave === 'costo_envio' ? { ...item, valor: '75.00' } : item,
      ),
    })
    renderPage()

    const costoInput = await screen.findByLabelText('Costo de envío')
    await user.clear(costoInput)
    await user.type(costoInput, '75')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(mockedUpdateConfiguracion).toHaveBeenCalledWith({
      items: [{ clave: 'costo_envio', valor: '75.00' }],
    })
  })

  it('does not overwrite dirty drafts on background refetch and resets dirty after save', async () => {
    const user = userEvent.setup()
    const { queryClient } = renderPage()

    const zonaInput = await screen.findByLabelText('Zona de entrega')
    await user.clear(zonaInput)
    await user.type(zonaInput, 'Córdoba')

    mockedGetConfiguracion.mockResolvedValueOnce({
      items: baseItems().map((item) =>
        item.clave === 'zona_entrega' ? { ...item, valor: 'Mendoza' } : item,
      ),
    })
    await queryClient.invalidateQueries({ queryKey: ['admin', 'configuracion'] })

    await waitFor(() => expect(mockedGetConfiguracion).toHaveBeenCalledTimes(2))
    expect(screen.getByLabelText('Zona de entrega')).toHaveValue('Córdoba')

    const savedItems = baseItems().map((item) =>
      item.clave === 'zona_entrega' ? { ...item, valor: 'Córdoba' } : item,
    )
    mockedUpdateConfiguracion.mockResolvedValueOnce({ items: savedItems })
    mockedGetConfiguracion.mockResolvedValueOnce({ items: savedItems })
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(await screen.findByText(CONFIG_SAVED_MESSAGE)).toBeInTheDocument()
    expect(screen.getByLabelText('Zona de entrega')).toHaveValue('Córdoba')

    const refreshedItems = baseItems().map((item) =>
      item.clave === 'zona_entrega' ? { ...item, valor: 'Rosario' } : item,
    )
    mockedGetConfiguracion.mockResolvedValueOnce({ items: refreshedItems })
    await queryClient.invalidateQueries({ queryKey: ['admin', 'configuracion'] })

    await waitFor(() =>
      expect(screen.getByLabelText('Zona de entrega')).toHaveValue('Rosario'),
    )
  })
})
