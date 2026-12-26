export interface AddressLike {
  calle: string
  numero: string
  piso_departamento?: string | null
  ciudad: string
  codigo_postal: string
}

export function formatAddress(address: AddressLike): string {
  const extra = address.piso_departamento ? `, ${address.piso_departamento}` : ''

  return `${address.calle} ${address.numero}${extra}, ${address.ciudad} (${address.codigo_postal})`
}
