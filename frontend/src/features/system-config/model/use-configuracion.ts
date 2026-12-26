import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  getConfiguracion,
  queryKeys,
  updateConfiguracion,
  type ActualizarConfiguracionPayload,
  type ConfiguracionResponse,
} from '@/shared/api'

export const CONFIGURACION_QUERY_KEY = queryKeys.admin.configuracion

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
      void queryClient.invalidateQueries({ queryKey: queryKeys.configuracion.publica })
    },
  })
}
