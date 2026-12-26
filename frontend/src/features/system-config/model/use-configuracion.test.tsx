import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  getConfiguracion,
  getPublicConfiguracion,
  updateConfiguracion,
  type ConfiguracionResponse,
  type PublicConfiguracion,
} from '@/shared/api'

import {
  CONFIGURACION_QUERY_KEY,
  PUBLIC_CONFIGURACION_QUERY_KEY,
  useConfiguracion,
  usePublicConfiguracion,
  useUpdateConfiguracion,
} from './use-configuracion'

vi.mock('@/shared/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/api')>()
  return {
    ...actual,
    getConfiguracion: vi.fn(),
    getPublicConfiguracion: vi.fn(),
    updateConfiguracion: vi.fn(),
  }
})

const mockedGetConfiguracion = vi.mocked(getConfiguracion)
const mockedGetPublicConfiguracion = vi.mocked(getPublicConfiguracion)
const mockedUpdateConfiguracion = vi.mocked(updateConfiguracion)

const response: ConfiguracionResponse = {
  items: [
    {
      clave: 'costo_envio',
      valor: '50.00',
      tipo: 'decimal',
      actualizado_por_id: null,
      actualizado_por: null,
      actualizado_en: null,
    },
  ],
}

function setup() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: 0 }, mutations: { retry: 0 } },
  })
  const setQueryDataSpy = vi.spyOn(queryClient, 'setQueryData')
  const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')

  function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  }

  return { queryClient, setQueryDataSpy, invalidateSpy, Wrapper }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('useConfiguracion', () => {
  it('uses the admin configuracion query key', () => {
    expect(CONFIGURACION_QUERY_KEY).toEqual(['admin', 'configuracion'])
  })

  it('fetches the configuration and exposes the response', async () => {
    mockedGetConfiguracion.mockResolvedValue(response)
    const { Wrapper } = setup()

    const { result } = renderHook(() => useConfiguracion(), { wrapper: Wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(mockedGetConfiguracion).toHaveBeenCalledTimes(1)
    expect(result.current.data).toEqual(response)
  })
})

describe('useUpdateConfiguracion', () => {
  it('sends the payload, writes the response to the cache and invalidates the query', async () => {
    const updated: ConfiguracionResponse = {
      items: [{ ...response.items[0], valor: '75.00', actualizado_por: 'Ada Lovelace' }],
    }
    mockedUpdateConfiguracion.mockResolvedValue(updated)
    const { setQueryDataSpy, invalidateSpy, Wrapper } = setup()
    const payload = { items: [{ clave: 'costo_envio', valor: '75.00' }] }

    const { result } = renderHook(() => useUpdateConfiguracion(), { wrapper: Wrapper })

    await act(async () => {
      await result.current.mutateAsync(payload)
    })

    expect(mockedUpdateConfiguracion).toHaveBeenCalledWith(payload)
    expect(setQueryDataSpy).toHaveBeenCalledWith(CONFIGURACION_QUERY_KEY, updated)
    await waitFor(() =>
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: CONFIGURACION_QUERY_KEY }),
    )
  })
})

describe('usePublicConfiguracion', () => {
  it('uses the public configuracion query key', () => {
    expect(PUBLIC_CONFIGURACION_QUERY_KEY).toEqual(['configuracion', 'publica'])
  })

  it('fetches the public configuration and exposes the response', async () => {
    const publicConfig: PublicConfiguracion = {
      costo_envio: 500,
      horario_atencion: 'Lun a Dom 10 a 23',
      mensaje_sistema: 'Envíos sin cargo hoy',
      zona_entrega: 'Palermo',
    }
    mockedGetPublicConfiguracion.mockResolvedValue(publicConfig)
    const { Wrapper } = setup()

    const { result } = renderHook(() => usePublicConfiguracion(), { wrapper: Wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(mockedGetPublicConfiguracion).toHaveBeenCalledTimes(1)
    expect(result.current.data).toEqual(publicConfig)
  })

  it('does not retry when the public configuration request fails', async () => {
    mockedGetPublicConfiguracion.mockRejectedValue(new Error('network error'))
    const { Wrapper } = setup()

    const { result } = renderHook(() => usePublicConfiguracion(), { wrapper: Wrapper })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(mockedGetPublicConfiguracion).toHaveBeenCalledTimes(1)
  })
})
