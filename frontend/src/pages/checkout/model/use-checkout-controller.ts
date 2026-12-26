import { useEffect, useRef, useState } from 'react'

import { useAddresses } from '@/features/addresses'
import {
  DEFAULT_FORMA_PAGO,
  buildCrearPedidoPayload,
  buildValidarPedidoPayload,
  clearConfirmationPedidoId,
  readConfirmationPedidoId,
  useCrearPedido,
  useValidarPedido,
  writeConfirmationPedidoId,
  type FormaPagoCodigo,
} from '@/features/checkout'
import { usePedidoDetail } from '@/features/order-visibility'
import { usePublicConfiguracion } from '@/features/system-config'
import { errorMessageFor, isApiError, type PedidoCreateResponse } from '@/shared/api'
import { useAuthStore } from '@/shared/stores/auth-store'
import { useCartStore } from '@/shared/stores/cart-store'

export type CheckoutStep = 'direccion' | 'pago' | 'resumen' | 'confirmacion'

export function useCheckoutController() {
  const userId = useAuthStore((state) => state.user?.id ?? null)
  const items = useCartStore((state) => state.items)
  const clearCart = useCartStore((state) => state.clearCart)
  const removeItem = useCartStore((state) => state.removeItem)
  const updateLinePrice = useCartStore((state) => state.updateLinePrice)

  const addressesQuery = useAddresses()
  const publicConfigQuery = usePublicConfiguracion()
  const addresses = addressesQuery.data
  const horarioAtencion = publicConfigQuery.data?.horario_atencion?.trim() || null
  const validarMutation = useValidarPedido()
  const crearMutation = useCrearPedido()
  const { mutate: runValidar } = validarMutation

  const [paso, setPaso] = useState<CheckoutStep>('direccion')
  const [direccionId, setDireccionId] = useState<number | null>(null)
  const [formaPago, setFormaPago] = useState<FormaPagoCodigo>(DEFAULT_FORMA_PAGO)
  const [notas, setNotas] = useState('')
  const [pedido, setPedido] = useState<PedidoCreateResponse | null>(null)
  const [createError, setCreateError] = useState<string | null>(null)
  const [storedPedidoId, setStoredPedidoId] = useState<number | null>(() =>
    readConfirmationPedidoId(userId),
  )
  const [rehydrateError, setRehydrateError] = useState<string | null>(null)
  const justCreatedRef = useRef(false)

  const confirmationDetailId =
    pedido === null && items.length === 0 ? storedPedidoId : null
  const detailQuery = usePedidoDetail(confirmationDetailId)

  useEffect(() => {
    if (items.length > 0 && pedido === null && !justCreatedRef.current) {
      clearConfirmationPedidoId()
      setStoredPedidoId(null)
    }
  }, [items.length, pedido])

  useEffect(() => {
    if (confirmationDetailId !== null && detailQuery.isError) {
      clearConfirmationPedidoId()
      setStoredPedidoId(null)
      setRehydrateError(
        isApiError(detailQuery.error)
          ? errorMessageFor(detailQuery.error).message
          : detailQuery.error instanceof Error
            ? detailQuery.error.message
            : 'No pudimos cargar el pedido.',
      )
    }
  }, [confirmationDetailId, detailQuery.isError, detailQuery.error])

  useEffect(() => {
    if (paso !== 'resumen' || items.length === 0) {
      return
    }

    runValidar(buildValidarPedidoPayload(items))
  }, [paso, items, runValidar])

  const selectedAddress = addresses?.find((entry) => entry.id === direccionId) ?? null

  const handleRemoveProduct = (productoId: number) => {
    setCreateError(null)
    removeItem(productoId)
  }

  const handleAcceptPriceChanges = () => {
    const cambios = validarMutation.data?.cambios_precio ?? []

    for (const cambio of cambios) {
      for (const item of items) {
        if (item.productoId === cambio.producto_id) {
          updateLinePrice(item.productoId, item.personalizacion, cambio.precio_actual)
        }
      }
    }

    setCreateError(null)
  }

  const handleConfirm = async () => {
    if (direccionId === null) {
      setCreateError('Elegí una dirección de entrega.')
      return
    }

    setCreateError(null)

    try {
      const created = await crearMutation.mutateAsync(
        buildCrearPedidoPayload({ items, direccionId, formaPago, notas }),
      )
      justCreatedRef.current = true
      writeConfirmationPedidoId(created.id, userId)
      clearCart()
      setPedido(created)
      setStoredPedidoId(created.id)
      setPaso('confirmacion')
    } catch (error) {
      if (isApiError(error)) {
        setCreateError(errorMessageFor(error).message)

        if (error.status === 409) {
          runValidar(buildValidarPedidoPayload(items))
        }
      } else {
        setCreateError('No se pudo crear el pedido. Intentá de nuevo.')
      }
    }
  }

  const validationErrorMessage = validarMutation.error
    ? isApiError(validarMutation.error)
      ? errorMessageFor(validarMutation.error).message
      : validarMutation.error.message
    : null

  return {
    paso,
    setPaso,
    items,
    addresses: addresses ?? [],
    addressesLoading: addressesQuery.isLoading,
    addressesError: addressesQuery.isError,
    selectedAddress,
    horarioAtencion,
    direccionId,
    setDireccionId,
    formaPago,
    setFormaPago,
    notas,
    setNotas,
    pedido,
    confirmationDetailId,
    rehydratedPedido: detailQuery.data ?? null,
    isRehydrating: confirmationDetailId !== null && detailQuery.isLoading,
    rehydrateError,
    validation: validarMutation.data ?? null,
    isValidating: validarMutation.isPending,
    isCreating: crearMutation.isPending,
    summaryError: createError ?? validationErrorMessage,
    handleRemoveProduct,
    handleAcceptPriceChanges,
    handleConfirm,
  }
}
