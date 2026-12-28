import { useMutation, useQueryClient } from '@tanstack/react-query'

import {
  crearPedido,
  queryKeys,
  validarPedido,
  type CambioPrecio,
  type CrearPedidoPayload,
  type PedidoCreateResponse,
  type PedidoItemPayload,
  type ProblemaValidacion,
  type ValidacionPedidoResponse,
  type ValidarItemPayload,
  type ValidarPedidoPayload,
} from '@/shared/api'
import { normalizeCustomization, type CartItem } from '@/shared/stores/cart-store'

export const PAYMENT_METHODS = [
  {
    codigo: 'MERCADOPAGO',
    label: 'MercadoPago',
    description: 'Pagá con saldo en cuenta, transferencia, QR o tarjeta en MercadoPago.',
  },
  {
    codigo: 'TARJETA',
    label: 'Tarjeta de crédito / débito',
    description: 'Ingresá los datos de tu tarjeta sin salir de la tienda.',
  },
  {
    codigo: 'EFECTIVO',
    label: 'Efectivo',
    description: 'Confirmamos tu pedido en el acto y pagás al recibirlo.',
  },
] as const

const HISTORICAL_PAYMENT_LABELS: Record<string, string> = {
  TRANSFERENCIA: 'Transferencia',
}

export type FormaPagoCodigo = (typeof PAYMENT_METHODS)[number]['codigo']

export const DEFAULT_FORMA_PAGO: FormaPagoCodigo = 'MERCADOPAGO'

export function exclusionesForItem(item: CartItem): number[] {
  return normalizeCustomization(item.personalizacion)?.exclusiones ?? []
}

export function buildValidarPedidoPayload(items: CartItem[]): ValidarPedidoPayload {
  return {
    items: items.map<ValidarItemPayload>((item) => ({
      producto_id: item.productoId,
      cantidad: item.cantidad,
      exclusiones: exclusionesForItem(item),
      precio_unitario: item.producto.precio,
    })),
  }
}

export interface CrearPedidoInput {
  items: CartItem[]
  direccionId: number
  formaPago: FormaPagoCodigo | string
  notas?: string | null
}

export function buildCrearPedidoPayload({
  items,
  direccionId,
  formaPago,
  notas,
}: CrearPedidoInput): CrearPedidoPayload {
  const payload: CrearPedidoPayload = {
    direccion_id: direccionId,
    forma_pago_codigo: formaPago,
    items: items.map<PedidoItemPayload>((item) => {
      const normalized = normalizeCustomization(item.personalizacion)
      const mapped: PedidoItemPayload = {
        producto_id: item.productoId,
        cantidad: item.cantidad,
        exclusiones: normalized?.exclusiones ?? [],
        precio_unitario: item.producto.precio,
      }

      if (normalized?.nota) {
        mapped.nota = normalized.nota
      }

      return mapped
    }),
  }

  const trimmedNotes = notas?.trim()

  if (trimmedNotes) {
    payload.notas = trimmedNotes
  }

  return payload
}

export function useValidarPedido() {
  return useMutation<ValidacionPedidoResponse, Error, ValidarPedidoPayload>({
    mutationFn: (payload) => validarPedido(payload),
  })
}

export function useCrearPedido() {
  const queryClient = useQueryClient()

  return useMutation<PedidoCreateResponse, Error, CrearPedidoPayload>({
    mutationFn: (payload) => crearPedido(payload),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.pedidos.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.productos.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.admin.metricas.all }),
      ])
    },
  })
}

export function paymentMethodLabel(codigo: string): string {
  return (
    PAYMENT_METHODS.find((method) => method.codigo === codigo)?.label ??
    HISTORICAL_PAYMENT_LABELS[codigo] ??
    codigo
  )
}

export type { CambioPrecio, ProblemaValidacion }
