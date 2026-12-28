import { api, type RequestOptions } from './client'

export type PagoStatus = 'pending' | 'in_process' | 'approved' | 'rejected' | 'cancelled'
export type PaymentTypeId = 'credit_card' | 'debit_card' | 'prepaid_card'

export interface CrearPagoPayload {
  pedido_id: number
  card_token: string
  payment_method_id: string
  payment_type_id?: PaymentTypeId
  installments?: number
  issuer_id?: string
}

export interface PagoResponse {
  id: number
  pedido_id: number
  mp_payment_id: string | null
  mp_status: PagoStatus
  mp_status_detail: string | null
  external_reference: string
  monto: number
  requiere_reembolso?: boolean
  incidencia_motivo?: string | null
  created_at: string
  updated_at: string
}

export interface PreferenciaPagoResponse {
  pago: PagoResponse
  preference_id: string
  init_point: string
  sandbox_init_point: string | null
}

export async function crearPago(payload: CrearPagoPayload): Promise<PagoResponse> {
  const { data } = await api.post<PagoResponse>('/pagos/crear', payload)
  return data
}

export async function crearPreferenciaPago(pedidoId: number): Promise<PreferenciaPagoResponse> {
  const { data } = await api.post<PreferenciaPagoResponse>('/pagos/preferencia', {
    pedido_id: pedidoId,
  })
  return data
}

export async function getPago(pedidoId: number, options?: RequestOptions): Promise<PagoResponse> {
  const { data } = options?.signal
    ? await api.get<PagoResponse>(`/pagos/${pedidoId}`, { signal: options.signal })
    : await api.get<PagoResponse>(`/pagos/${pedidoId}`)
  return data
}

export async function sincronizarPago(pedidoId: number): Promise<PagoResponse> {
  const { data } = await api.post<PagoResponse>(`/pagos/${pedidoId}/sincronizar`)
  return data
}
