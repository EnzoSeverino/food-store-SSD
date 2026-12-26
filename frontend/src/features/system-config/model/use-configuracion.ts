import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  getConfiguracion,
  getPublicConfiguracion,
  queryKeys,
  updateConfiguracion,
  type ActualizarConfiguracionPayload,
  type ConfiguracionResponse,
  type PublicConfiguracion,
} from '@/shared/api'

export const CONFIGURACION_QUERY_KEY = queryKeys.admin.configuracion
export const PUBLIC_CONFIGURACION_QUERY_KEY = queryKeys.configuracion.publica

export function useConfiguracion() {
  return useQuery<ConfiguracionResponse>({
    queryKey: CONFIGURACION_QUERY_KEY,
    queryFn: ({ signal }) => getConfiguracion({ signal }),
  })
}

export function usePublicConfiguracion() {
  return useQuery<PublicConfiguracion>({
    queryKey: PUBLIC_CONFIGURACION_QUERY_KEY,
    queryFn: ({ signal }) => getPublicConfiguracion({ signal }),
    staleTime: 5 * 60_000,
    retry: false,
  })
}

export function useUpdateConfiguracion() {
  const queryClient = useQueryClient()

  return useMutation<ConfiguracionResponse, unknown, ActualizarConfiguracionPayload>({
    mutationFn: (payload) => updateConfiguracion(payload),
    onSuccess: (response) => {
      queryClient.setQueryData(CONFIGURACION_QUERY_KEY, response)
      void queryClient.invalidateQueries({ queryKey: CONFIGURACION_QUERY_KEY })
      void queryClient.invalidateQueries({ queryKey: queryKeys.configuracion.publica })
    },
  })
}
