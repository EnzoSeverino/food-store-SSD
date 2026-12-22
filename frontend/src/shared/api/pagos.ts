import { api } from './client'

export type PagoStatus = 'pending' | 'in_process' | 'approved' | 'rejected' | 'cancelled'

export interface CrearPagoPayload {
  pedido_id: number
  card_token: string
  payment_method_id: string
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
  created_at: string
  updated_at: string
}

export async function crearPago(payload: CrearPagoPayload): Promise<PagoResponse> {
  const { data } = await api.post<PagoResponse>('/pagos/crear', payload)
  return data
}

export async function getPago(pedidoId: number): Promise<PagoResponse> {
  const { data } = await api.get<PagoResponse>(`/pagos/${pedidoId}`)
  return data
}
