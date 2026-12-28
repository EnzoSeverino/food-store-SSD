import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { chooseSelectOption } from '@/test/select-option'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()
  return {
    ...actual,
    getMetricasResumen: vi.fn(),
    getMetricasVentas: vi.fn(),
    getMetricasProductosTop: vi.fn(),
    getMetricasPedidosPorEstado: vi.fn(),
  }
})

import { defaultDateRange, metricDatePresetRange } from '@/features/metrics-dashboard'
import {
  ApiError,
  getMetricasPedidosPorEstado,
  getMetricasProductosTop,
  getMetricasResumen,
  getMetricasVentas,
  type MetricProductosTopResponse,
  type MetricResumen,
  type MetricVentasResponse,
} from '@/shared/api'
import { formatPrice } from '@/shared/lib'

import { AdminMetricasPage, INVALID_RANGE_MESSAGE } from './AdminMetricasPage'

const mockedResumen = vi.mocked(getMetricasResumen)
const mockedVentas = vi.mocked(getMetricasVentas)
const mockedRanking = vi.mocked(getMetricasProductosTop)
const mockedDistribucion = vi.mocked(getMetricasPedidosPorEstado)

const normalizeSpaces = (value: string) => value.replace(/[\u00a0\u202f]/g, ' ')

const resumen: MetricResumen = {
  desde: '2026-01-01',
  hasta: '2026-01-31',
  total_ventas: 599.5,
  cantidad_pedidos: 2,
  usuarios_registrados: 3,
  pedidos_por_estado: [
    { estado_codigo: 'PENDIENTE', cantidad: 2 },
    { estado_codigo: 'CONFIRMADO', cantidad: 0 },
    { estado_codigo: 'EN_PREP', cantidad: 0 },
    { estado_codigo: 'EN_CAMINO', cantidad: 0 },
    { estado_codigo: 'ENTREGADO', cantidad: 1 },
  ],
  productos_top: [],
}

const ventas: MetricVentasResponse = {
  granularidad: 'dia',
  desde: '2026-01-01',
  hasta: '2026-01-31',
  puntos: [{ periodo: '2026-01-05', monto_total: 150, cantidad_pedidos: 2 }],
}

const ranking: MetricProductosTopResponse = {
  top: 10,
  desde: '2026-01-01',
  hasta: '2026-01-31',
  items: [
    {
      producto_id: 1,
      nombre: 'Milanesa',
      cantidad_vendida: 3,
      ingreso_total: 450,
    },
  ],
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: 0 } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <AdminMetricasPage />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  mockedResumen.mockReset().mockResolvedValue(resumen)
  mockedVentas.mockReset().mockResolvedValue(ventas)
  mockedRanking.mockReset().mockResolvedValue(ranking)
  mockedDistribucion.mockReset()
})

describe('AdminMetricasPage', () => {
  it('loads the dashboard with the last 30 UTC days, dia granularity and top 10', async () => {
    const expectedRange = defaultDateRange()
    renderPage()

    expect(screen.getByRole('heading', { name: 'Métricas' })).toBeInTheDocument()
    expect(screen.getByLabelText('Desde')).toHaveValue(expectedRange.desde)
    expect(screen.getByLabelText('Hasta')).toHaveValue(expectedRange.hasta)
    expect(screen.getByLabelText('Granularidad')).toHaveAttribute('data-value', 'dia')

    await waitFor(() =>
      expect(mockedResumen).toHaveBeenCalledWith(expectedRange, {
        signal: expect.any(AbortSignal),
      }),
    )
    expect(mockedVentas).toHaveBeenCalledWith(
      { ...expectedRange, granularidad: 'dia' },
      { signal: expect.any(AbortSignal) },
    )
    expect(mockedRanking).toHaveBeenCalledWith(
      { ...expectedRange, top: 10 },
      { signal: expect.any(AbortSignal) },
    )
    expect(mockedDistribucion).not.toHaveBeenCalled()

    expect(await screen.findByText(normalizeSpaces(formatPrice(599.5)))).toBeInTheDocument()

    const salesTable = screen.getByRole('table', { name: 'Ventas por período' })
    const salesRow = within(salesTable).getByText('05/01/2026').closest('tr') as HTMLElement
    expect(within(salesRow).getByText(normalizeSpaces(formatPrice(150)))).toBeInTheDocument()
    expect(within(salesRow).getByText('2')).toBeInTheDocument()

    const rankingTable = screen.getByRole('table', { name: 'Ranking de productos' })
    const productRow = within(rankingTable).getByText('Milanesa').closest('tr') as HTMLElement
    expect(within(productRow).getByText('3')).toBeInTheDocument()
    expect(within(productRow).getByText(normalizeSpaces(formatPrice(450)))).toBeInTheDocument()

    const statusList = screen.getByRole('list', { name: 'Pedidos por estado' })
    const pendienteItem = within(statusList).getByText('Pendiente').closest('li') as HTMLElement
    expect(within(pendienteItem).getByText('2')).toBeInTheDocument()
    const entregadoItem = within(statusList).getByText('Entregado').closest('li') as HTMLElement
    expect(within(entregadoItem).getByText('1')).toBeInTheDocument()
  })

  it('re-queries when the date range or granularity changes', async () => {
    const expectedRange = defaultDateRange()
    const user = userEvent.setup()
    renderPage()

    await screen.findByText(normalizeSpaces(formatPrice(599.5)))
    mockedResumen.mockClear()
    mockedVentas.mockClear()
    mockedRanking.mockClear()
    mockedDistribucion.mockClear()

    fireEvent.change(screen.getByLabelText('Desde'), {
      target: { value: '2026-01-01' },
    })

    await waitFor(() =>
      expect(mockedResumen).toHaveBeenLastCalledWith(
        {
          desde: '2026-01-01',
          hasta: expectedRange.hasta,
        },
        { signal: expect.any(AbortSignal) },
      ),
    )
    expect(mockedVentas).toHaveBeenLastCalledWith(
      {
        desde: '2026-01-01',
        hasta: expectedRange.hasta,
        granularidad: 'dia',
      },
      { signal: expect.any(AbortSignal) },
    )
    expect(mockedRanking).toHaveBeenLastCalledWith(
      {
        desde: '2026-01-01',
        hasta: expectedRange.hasta,
        top: 10,
      },
      { signal: expect.any(AbortSignal) },
    )
    expect(mockedDistribucion).not.toHaveBeenCalled()

    await chooseSelectOption(user, screen.getByLabelText('Granularidad'), 'Semana')

    await waitFor(() =>
      expect(mockedVentas).toHaveBeenLastCalledWith(
        {
          desde: '2026-01-01',
          hasta: expectedRange.hasta,
          granularidad: 'semana',
        },
        { signal: expect.any(AbortSignal) },
      ),
    )
  })

  it('blocks requests and shows an alert when desde is after hasta', async () => {
    renderPage()
    await screen.findByText(normalizeSpaces(formatPrice(599.5)))

    expect(mockedResumen).toHaveBeenCalledTimes(1)
    expect(mockedVentas).toHaveBeenCalledTimes(1)
    expect(mockedRanking).toHaveBeenCalledTimes(1)
    expect(mockedDistribucion).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('Desde'), {
      target: { value: '2999-12-31' },
    })

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(INVALID_RANGE_MESSAGE)
    expect(screen.queryByText(normalizeSpaces(formatPrice(599.5)))).not.toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()

    expect(mockedResumen).toHaveBeenCalledTimes(1)
    expect(mockedVentas).toHaveBeenCalledTimes(1)
    expect(mockedRanking).toHaveBeenCalledTimes(1)
    expect(mockedDistribucion).not.toHaveBeenCalled()
  })

  it('shows a loading status while metric queries are pending', () => {
    mockedResumen.mockImplementation(() => new Promise<MetricResumen>(() => {}))
    mockedVentas.mockImplementation(() => new Promise<MetricVentasResponse>(() => {}))
    mockedRanking.mockImplementation(() => new Promise<MetricProductosTopResponse>(() => {}))
    renderPage()

    expect(screen.getByRole('status')).toHaveTextContent('Cargando métricas...')
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.queryByText('Ventas del período')).not.toBeInTheDocument()
  })

  it('shows an alert with the mapped error when a metric query fails', async () => {
    mockedResumen.mockRejectedValueOnce(
      new ApiError({
        status: 500,
        type: 'urn:foodstore:error:internal',
        title: 'Internal Server Error',
      }),
    )
    renderPage()

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Error interno, intentá de nuevo más tarde')
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('shows explicit empty states when the chart datasets are empty', async () => {
    mockedResumen.mockResolvedValue({
      ...resumen,
      total_ventas: 0,
      cantidad_pedidos: 0,
      usuarios_registrados: 0,
      pedidos_por_estado: resumen.pedidos_por_estado.map((item) => ({ ...item, cantidad: 0 })),
    })
    mockedVentas.mockResolvedValue({ ...ventas, puntos: [] })
    mockedRanking.mockResolvedValue({ ...ranking, items: [] })
    renderPage()

    expect(
      await screen.findByText('No hay ventas para el período seleccionado.'),
    ).toBeInTheDocument()
    expect(
      screen.getByText('No hay productos vendidos en el período seleccionado.'),
    ).toBeInTheDocument()
    expect(screen.getByText('No hay pedidos para el período seleccionado.')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Pedidos por estado' })).not.toBeInTheDocument()
  })

  it('renders pending orders KPI card when resumen includes pending fields', async () => {
    mockedResumen.mockResolvedValue({
      ...resumen,
      pendientes_cantidad: 4,
      pendientes_monto: 750.25,
    })
    renderPage()

    expect(await screen.findByText('Pedidos pendientes')).toBeInTheDocument()
    expect(screen.getByText('4')).toBeInTheDocument()
    expect(screen.getByText(normalizeSpaces(formatPrice(750.25)))).toBeInTheDocument()
  })

  it('highlights the default 30d preset and switches ranges via preset buttons', async () => {
    const expected7d = metricDatePresetRange('7d')
    const expectedMonth = metricDatePresetRange('month')
    const user = userEvent.setup()
    renderPage()

    await screen.findByText(normalizeSpaces(formatPrice(599.5)))
    const btn7d = screen.getByRole('button', { name: 'Últimos 7 días' })
    const btn30d = screen.getByRole('button', { name: 'Últimos 30 días' })
    const btnMonth = screen.getByRole('button', { name: 'Mes actual' })

    expect(btn30d).toHaveAttribute('aria-pressed', 'true')
    expect(btn7d).toHaveAttribute('aria-pressed', 'false')

    await user.click(btn7d)
    expect(btn7d).toHaveAttribute('aria-pressed', 'true')
    expect(btn30d).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByLabelText('Desde')).toHaveValue(expected7d.desde)
    expect(screen.getByLabelText('Hasta')).toHaveValue(expected7d.hasta)
    await waitFor(() =>
      expect(mockedResumen).toHaveBeenLastCalledWith(expected7d, {
        signal: expect.any(AbortSignal),
      }),
    )

    await user.click(btnMonth)
    expect(btnMonth).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText('Desde')).toHaveValue(expectedMonth.desde)
    expect(screen.getByLabelText('Hasta')).toHaveValue(expectedMonth.hasta)
    await waitFor(() =>
      expect(mockedResumen).toHaveBeenLastCalledWith(expectedMonth, {
        signal: expect.any(AbortSignal),
      }),
    )
  })
})
