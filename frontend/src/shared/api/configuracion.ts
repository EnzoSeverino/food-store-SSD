import { api, type RequestOptions } from './client'

export type ConfiguracionTipo = 'decimal' | 'texto'

export interface ConfiguracionItem {
  clave: string
  valor: string
  tipo: ConfiguracionTipo
  actualizado_por_id: number | null
  actualizado_por: string | null
  actualizado_en: string | null
}

export interface ConfiguracionResponse {
  items: ConfiguracionItem[]
}

export interface PublicConfiguracion {
  costo_envio: number
  horario_atencion: string
  mensaje_sistema: string
  zona_entrega: string
}

export interface ActualizarConfiguracionItemPayload {
  clave: string
  valor: string
}

export interface ActualizarConfiguracionPayload {
  items: ActualizarConfiguracionItemPayload[]
}

export async function getConfiguracion(options?: RequestOptions): Promise<ConfiguracionResponse> {
  const { data } = options?.signal
    ? await api.get<ConfiguracionResponse>('/admin/configuracion', { signal: options.signal })
    : await api.get<ConfiguracionResponse>('/admin/configuracion')

  return data
}

export async function getPublicConfiguracion(
  options?: RequestOptions,
): Promise<PublicConfiguracion> {
  const { data } = await api.get<PublicConfiguracion>('/configuracion/publica', {
    skipErrorToast: true,
    ...(options?.signal ? { signal: options.signal } : {}),
  })

  return data
}

export async function updateConfiguracion(
  payload: ActualizarConfiguracionPayload,
): Promise<ConfiguracionResponse> {
  const { data } = await api.put<ConfiguracionResponse>('/admin/configuracion', payload)

  return data
}
