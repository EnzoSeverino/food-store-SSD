import { Link, useNavigate } from 'react-router-dom'

import {
  AddressStep,
  OrderConfirmation,
  PaymentStep,
  SummaryStep,
} from '@/features/checkout'
import { Skeleton } from '@/shared/ui'

import { useCheckoutController } from '../model/use-checkout-controller'

export function CheckoutPage() {
  const navigate = useNavigate()
  const controller = useCheckoutController()

  if (controller.pedido && controller.paso === 'confirmacion') {
    return (
      <section className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-2xl font-semibold text-slate-900">Finalizar compra</h1>
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <OrderConfirmation pedido={controller.pedido} />
        </div>
      </section>
    )
  }

  if (controller.isRehydrating) {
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

  if (controller.confirmationDetailId !== null && controller.rehydratedPedido) {
    return (
      <section className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-2xl font-semibold text-slate-900">Finalizar compra</h1>
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <OrderConfirmation pedido={controller.rehydratedPedido} />
        </div>
      </section>
    )
  }

  if (!controller.pedido && controller.items.length === 0) {
    return (
      <section className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="text-2xl font-semibold text-slate-900">Finalizar compra</h1>
        {controller.rehydrateError ? (
          <p
            role="alert"
            className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            {controller.rehydrateError}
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

  return (
    <section className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-2xl font-semibold text-slate-900">Finalizar compra</h1>
      {controller.rehydrateError ? (
        <p
          role="alert"
          className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {controller.rehydrateError}
        </p>
      ) : null}
      <div className="mt-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        {controller.paso === 'direccion' ? (
          <AddressStep
            addresses={controller.addresses}
            isLoading={controller.addressesLoading}
            isError={controller.addressesError}
            selectedId={controller.direccionId}
            onSelect={controller.setDireccionId}
            onContinue={() => controller.setPaso('pago')}
          />
        ) : null}

        {controller.paso === 'pago' ? (
          <PaymentStep
            value={controller.formaPago}
            onChange={controller.setFormaPago}
            onBack={() => controller.setPaso('direccion')}
            onContinue={() => controller.setPaso('resumen')}
          />
        ) : null}

        {controller.paso === 'resumen' ? (
          <SummaryStep
            address={controller.selectedAddress}
            formaPago={controller.formaPago}
            items={controller.items}
            notas={controller.notas}
            onNotasChange={controller.setNotas}
            validation={controller.validation}
            isValidating={controller.isValidating}
            isCreating={controller.isCreating}
            errorMessage={controller.summaryError}
            onBack={() => controller.setPaso('pago')}
            onConfirm={controller.handleConfirm}
            onRemoveProduct={controller.handleRemoveProduct}
            onAcceptPriceChanges={controller.handleAcceptPriceChanges}
            onReturnToCart={() => navigate('/carrito')}
          />
        ) : null}
      </div>
    </section>
  )
}
