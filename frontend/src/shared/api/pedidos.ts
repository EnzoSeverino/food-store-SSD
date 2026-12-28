import { api, type RequestOptions } from './client'
import type { PagoResponse } from './pagos'

export interface PedidoItemPayload {
  producto_id: number
  cantidad: number
  exclusiones?: number[]
  nota?: string
  precio_unitario?: number
}

export interface CrearPedidoPayload {
  direccion_id: number
  forma_pago_codigo: string
  notas?: string
  items: PedidoItemPayload[]
}

export interface DireccionSnapshot {
  direccion_id: number
  calle: string
  numero: string
  piso_departamento: string | null
  ciudad: string
  codigo_postal: string
}

export interface PedidoItemResponse {
  producto_id: number
  nombre_snapshot: string
  precio_snapshot: number
  cantidad: number
  personalizacion: number[]
  nota: string | null
  subtotal: number
}

export interface PedidoCreateResponse {
  id: number
  estado_codigo: string
  forma_pago_codigo: string
  subtotal: number
  costo_envio: number
  total: number
  notas: string | null
  direccion_snapshot: DireccionSnapshot
  items: PedidoItemResponse[]
  created_at: string
}

export interface ValidarItemPayload {
  producto_id: number
  cantidad: number
  exclusiones?: number[]
  precio_unitario: number
}

export interface ValidarPedidoPayload {
  items: ValidarItemPayload[]
}

export interface ProblemaValidacion {
  producto_id: number
  nombre: string | null
  codigo: 'no_encontrado' | 'eliminado' | 'no_disponible' | 'stock_insuficiente'
  cantidad_solicitada: number
  stock_disponible: number | null
}

export interface CambioPrecio {
  producto_id: number
  nombre: string
  precio_carrito: number
  precio_actual: number
}

export interface ValidacionPedidoResponse {
  valido: boolean
  cambios_precio: CambioPrecio[]
  problemas: ProblemaValidacion[]
  subtotal: number
  costo_envio: number
  total: number
}

export type EstadoPedidoCodigo =
  'PENDIENTE' | 'CONFIRMADO' | 'EN_PREP' | 'EN_CAMINO' | 'ENTREGADO' | 'CANCELADO'

export interface HistorialEstadoPedido {
  id: number
  pedido_id: number
  estado_desde: EstadoPedidoCodigo | null
  estado_nuevo: EstadoPedidoCodigo
  usuario_id: number | null
  actor: string
  motivo: string | null
  created_at: string
}

export interface AvanzarEstadoPayload {
  nuevo_estado: EstadoPedidoCodigo
  motivo?: string
}

export interface PedidoEstadoResponse {
  id: number
  estado_codigo: EstadoPedidoCodigo
  total: number
  created_at: string
  updated_at: string
}

export interface PedidoListParams {
  skip?: number
  limit?: number
  estado?: EstadoPedidoCodigo
  desde?: string
  hasta?: string
  busqueda?: string
  solo_propios?: boolean
}

export interface PedidoListItem {
  id: number
  estado_codigo: EstadoPedidoCodigo
  total: number
  created_at: string
  cantidad_items: number
  cliente_nombre: string
}

export interface PedidoListResponse {
  items: PedidoListItem[]
  total: number
  skip: number
  limit: number
}

export interface ExclusionIngrediente {
  ingrediente_id: number
  nombre: string
}

export interface PedidoItemDetail extends PedidoItemResponse {
  exclusiones: ExclusionIngrediente[]
}

export interface PedidoCliente {
  id: number
  nombre: string
  apellido: string
  email: string
}

export interface PedidoDetailResponse {
  id: number
  estado_codigo: EstadoPedidoCodigo
  forma_pago_codigo: string
  notas: string | null
  direccion_snapshot: DireccionSnapshot
  cliente: PedidoCliente
  items: PedidoItemDetail[]
  historial: HistorialEstadoPedido[]
  subtotal: number
  costo_envio: number
  total: number
  pago: PagoResponse | null
  created_at: string
  updated_at: string
}

export async function crearPedido(payload: CrearPedidoPayload): Promise<PedidoCreateResponse> {
  const { data } = await api.post<PedidoCreateResponse>('/pedidos', payload)
  return data
}

export async function validarPedido(
  payload: ValidarPedidoPayload,
): Promise<ValidacionPedidoResponse> {
  const { data } = await api.post<ValidacionPedidoResponse>('/pedidos/validar', payload)
  return data
}

export async function getPedidos(
  params?: PedidoListParams,
  options?: RequestOptions,
): Promise<PedidoListResponse> {
  const { data } = await api.get<PedidoListResponse>('/pedidos', {
    params,
    ...(options?.signal ? { signal: options.signal } : {}),
  })
  return data
}

export async function getPedido(
  pedidoId: number,
  options?: RequestOptions,
): Promise<PedidoDetailResponse> {
  const { data } = options?.signal
    ? await api.get<PedidoDetailResponse>(`/pedidos/${pedidoId}`, { signal: options.signal })
    : await api.get<PedidoDetailResponse>(`/pedidos/${pedidoId}`)
  return data
}

export async function obtenerHistorial(
  pedidoId: number,
  options?: RequestOptions,
): Promise<HistorialEstadoPedido[]> {
  const { data } = options?.signal
    ? await api.get<HistorialEstadoPedido[]>(`/pedidos/${pedidoId}/historial`, {
        signal: options.signal,
      })
    : await api.get<HistorialEstadoPedido[]>(`/pedidos/${pedidoId}/historial`)
  return data
}

export async function avanzarEstado(
  pedidoId: number,
  payload: AvanzarEstadoPayload,
): Promise<PedidoEstadoResponse> {
  const { data } = await api.patch<PedidoEstadoResponse>(`/pedidos/${pedidoId}/estado`, payload)
  return data
}
