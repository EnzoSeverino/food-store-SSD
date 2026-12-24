import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  getConfiguracion,
  updateConfiguracion,
  type ActualizarConfiguracionPayload,
  type ConfiguracionResponse,
} from '@/shared/api'

export const CONFIGURACION_QUERY_KEY = ['admin', 'configuracion'] as const

export function useConfiguracion() {
  return useQuery<ConfiguracionResponse>({
    queryKey: CONFIGURACION_QUERY_KEY,
    queryFn: () => getConfiguracion(),
  })
}

export function useUpdateConfiguracion() {
  const queryClient = useQueryClient()

  return useMutation<ConfiguracionResponse, unknown, ActualizarConfiguracionPayload>({
    mutationFn: (payload) => updateConfiguracion(payload),
    onSuccess: (response) => {
      queryClient.setQueryData(CONFIGURACION_QUERY_KEY, response)
      void queryClient.invalidateQueries({ queryKey: CONFIGURACION_QUERY_KEY })
    },
  })
}
