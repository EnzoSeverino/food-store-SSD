import { api } from './client'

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

export async function getConfiguracion(): Promise<ConfiguracionResponse> {
  const { data } = await api.get<ConfiguracionResponse>('/admin/configuracion')

  return data
}

export async function getPublicConfiguracion(): Promise<PublicConfiguracion> {
  const { data } = await api.get<PublicConfiguracion>('/configuracion/publica', {
    skipErrorToast: true,
  })

  return data
}

export async function updateConfiguracion(
  payload: ActualizarConfiguracionPayload,
): Promise<ConfiguracionResponse> {
  const { data } = await api.put<ConfiguracionResponse>('/admin/configuracion', payload)

  return data
}
