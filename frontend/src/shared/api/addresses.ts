import { api, type RequestOptions } from './client'

export interface Address {
  id: number
  calle: string
  numero: string
  piso_departamento: string | null
  ciudad: string
  codigo_postal: string
  es_principal: boolean
}

export interface AddressPayload {
  calle: string
  numero: string
  piso_departamento?: string | null
  ciudad: string
  codigo_postal: string
}

export async function getMyAddresses(options?: RequestOptions): Promise<Address[]> {
  const { data } = options?.signal
    ? await api.get<Address[]>('/direcciones', { signal: options.signal })
    : await api.get<Address[]>('/direcciones')
  return data
}

export async function createAddress(payload: AddressPayload): Promise<Address> {
  const { data } = await api.post<Address>('/direcciones', payload)
  return data
}

export async function updateAddress(id: number, payload: AddressPayload): Promise<Address> {
  const { data } = await api.put<Address>(`/direcciones/${id}`, payload)
  return data
}

export async function deleteAddress(id: number): Promise<void> {
  await api.delete(`/direcciones/${id}`)
}

export async function setPrincipalAddress(id: number): Promise<Address> {
  const { data } = await api.patch<Address>(`/direcciones/${id}/principal`)
  return data
}
