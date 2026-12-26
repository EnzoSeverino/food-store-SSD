import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { useAddresses } from '@/features/addresses'
import {
  AddressStep,
  DEFAULT_FORMA_PAGO,
  OrderConfirmation,
  PaymentStep,
  SummaryStep,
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
import { errorMessageFor, isApiError, type PedidoCreateResponse } from '@/shared/api'
import { useAuthStore } from '@/shared/stores/auth-store'
import { useCartStore } from '@/shared/stores/cart-store'
import { Skeleton } from '@/shared/ui'

type CheckoutStep = 'direccion' | 'pago' | 'resumen' | 'confirmacion'

export function CheckoutPage() {
  const navigate = useNavigate()
  const userId = useAuthStore((state) => state.user?.id ?? null)
  const items = useCartStore((state) => state.items)
  const clearCart = useCartStore((state) => state.clearCart)
  const removeItem = useCartStore((state) => state.removeItem)
  const updateLinePrice = useCartStore((state) => state.updateLinePrice)

  const addressesQuery = useAddresses()
  const addresses = addressesQuery.data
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

  const address = addresses?.find((entry) => entry.id === direccionId) ?? null

  if (pedido && paso === 'confirmacion') {
    return (
      <section className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-2xl font-semibold text-slate-900">Finalizar compra</h1>
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <OrderConfirmation pedido={pedido} />
        </div>
      </section>
    )
  }

  if (confirmationDetailId !== null && detailQuery.isLoading) {
    return (
      <section className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-2xl font-semibold text-slate-900">Finalizar compra</h1>
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div aria-busy="true" className="space-y-3">
            <p role="status" className="text-sm text-slate-600">
              Cargando pedido...
            </p>
            <Skeleton className="h-8 w-48" />
            <Skeleton className="h-24 w-full" />
          </div>
        </div>
      </section>
    )
  }

  if (confirmationDetailId !== null && detailQuery.data) {
    return (
      <section className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-2xl font-semibold text-slate-900">Finalizar compra</h1>
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <OrderConfirmation pedido={detailQuery.data} />
        </div>
      </section>
    )
  }

  if (!pedido && items.length === 0) {
    return (
      <section className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-2xl font-semibold text-slate-900">Finalizar compra</h1>
        {rehydrateError ? (
          <p
            role="alert"
            className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            {rehydrateError}
          </p>
        ) : null}
        <div className="mt-6 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-slate-700">
          <p className="font-medium text-slate-900">Tu carrito está vacío.</p>
          <p className="mt-1 text-sm">Agregá productos del catálogo para iniciar un pedido.</p>
          <Link
            to="/"
            className="mt-4 inline-block text-sm font-medium text-brand-700 hover:text-brand-800 hover:underline"
          >
            Ir al catálogo
          </Link>
        </div>
      </section>
    )
  }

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

  return (
    <section className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-2xl font-semibold text-slate-900">Finalizar compra</h1>
      {rehydrateError ? (
        <p
          role="alert"
          className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {rehydrateError}
        </p>
      ) : null}
      <div className="mt-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        {paso === 'direccion' ? (
          <AddressStep
            addresses={addresses ?? []}
            isLoading={addressesQuery.isLoading}
            isError={addressesQuery.isError}
            selectedId={direccionId}
            onSelect={setDireccionId}
            onContinue={() => setPaso('pago')}
          />
        ) : null}

        {paso === 'pago' ? (
          <PaymentStep
            value={formaPago}
            onChange={setFormaPago}
            onBack={() => setPaso('direccion')}
            onContinue={() => setPaso('resumen')}
          />
        ) : null}

        {paso === 'resumen' ? (
          <SummaryStep
            address={address}
            formaPago={formaPago}
            items={items}
            notas={notas}
            onNotasChange={setNotas}
            validation={validarMutation.data ?? null}
            isValidating={validarMutation.isPending}
            isCreating={crearMutation.isPending}
            errorMessage={createError ?? validationErrorMessage}
            onBack={() => setPaso('pago')}
            onConfirm={handleConfirm}
            onRemoveProduct={handleRemoveProduct}
            onAcceptPriceChanges={handleAcceptPriceChanges}
            onReturnToCart={() => navigate('/carrito')}
          />
        ) : null}
      </div>
    </section>
  )
}
