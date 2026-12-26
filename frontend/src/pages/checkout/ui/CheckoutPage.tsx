import { Check, ShoppingCart } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'

import {
  AddressStep,
  OrderConfirmation,
  PaymentStep,
  SummaryStep,
} from '@/features/checkout'
import { cn } from '@/shared/lib'
import { Alert, Card, EmptyState, PageContainer, Skeleton, buttonVariants } from '@/shared/ui'

import { useCheckoutController, type CheckoutStep } from '../model/use-checkout-controller'

const WIZARD_STEPS: ReadonlyArray<{ id: Exclude<CheckoutStep, 'confirmacion'>; label: string }> = [
  { id: 'direccion', label: 'Dirección' },
  { id: 'pago', label: 'Pago' },
  { id: 'resumen', label: 'Resumen' },
]

function CheckoutStepper({ paso }: { paso: Exclude<CheckoutStep, 'confirmacion'> }) {
  const currentIndex = WIZARD_STEPS.findIndex((step) => step.id === paso)

  return (
    <ol aria-label="Pasos de compra" className="mt-5 flex flex-wrap items-center gap-3">
      {WIZARD_STEPS.map((step, index) => {
        const isCompleted = index < currentIndex
        const isCurrent = index === currentIndex

        return (
          <li key={step.id} className="flex items-center gap-2">
            <span
              aria-current={isCurrent ? 'step' : undefined}
              className={cn(
                'flex size-7 items-center justify-center rounded-full text-xs font-semibold transition-colors',
                isCompleted
                  ? 'bg-success-50 text-success-700 border border-success-200'
                  : isCurrent
                    ? 'bg-brand-600 text-white'
                    : 'bg-surface-muted text-ink-muted border border-border',
              )}
            >
              {isCompleted ? <Check className="size-3.5" aria-hidden="true" /> : index + 1}
            </span>
            <span
              className={cn(
                'text-sm font-medium',
                isCurrent ? 'text-ink' : isCompleted ? 'text-ink-muted' : 'text-ink-subtle',
              )}
            >
              {step.label}
            </span>
            {index < WIZARD_STEPS.length - 1 ? (
              <span aria-hidden="true" className="mx-1 h-px w-6 bg-border-strong sm:w-10" />
            ) : null}
          </li>
        )
      })}
    </ol>
  )
}

export function CheckoutPage() {
  const navigate = useNavigate()
  const controller = useCheckoutController()

  if (controller.pedido && controller.paso === 'confirmacion') {
    return (
      <PageContainer size="md">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Finalizar compra
        </h1>
        <Card padding="lg" className="mt-6">
          <OrderConfirmation pedido={controller.pedido} />
        </Card>
      </PageContainer>
    )
  }

  if (controller.isRehydrating) {
    return (
      <PageContainer size="md">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Finalizar compra
        </h1>
        <Card padding="lg" className="mt-6">
          <div aria-busy="true" className="space-y-3">
            <p role="status" className="text-sm text-ink-muted">
              Cargando pedido...
            </p>
            <Skeleton className="h-8 w-48" />
            <Skeleton className="h-24 w-full" />
          </div>
        </Card>
      </PageContainer>
    )
  }

  if (controller.confirmationDetailId !== null && controller.rehydratedPedido) {
    return (
      <PageContainer size="md">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Finalizar compra
        </h1>
        <Card padding="lg" className="mt-6">
          <OrderConfirmation pedido={controller.rehydratedPedido} />
        </Card>
      </PageContainer>
    )
  }

  if (!controller.pedido && controller.items.length === 0) {
    return (
      <PageContainer size="md">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Finalizar compra
        </h1>
        {controller.rehydrateError ? (
          <Alert variant="error" className="mt-4">
            {controller.rehydrateError}
          </Alert>
        ) : null}
        <EmptyState
          className="mt-6"
          icon={<ShoppingCart className="size-10" />}
          title="Tu carrito está vacío."
          description="Agregá productos del catálogo para iniciar un pedido."
          action={
            <Link to="/" className={buttonVariants('primary', 'sm')}>
              Ir al catálogo
            </Link>
          }
        />
      </PageContainer>
    )
  }

  const wizardStep =
    controller.paso === 'confirmacion' ? 'resumen' : controller.paso

  return (
    <PageContainer size={controller.paso === 'resumen' ? 'xl' : 'md'}>
      <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
        Finalizar compra
      </h1>
      <CheckoutStepper paso={wizardStep} />

      {controller.rehydrateError ? (
        <Alert variant="error" className="mt-4">
          {controller.rehydrateError}
        </Alert>
      ) : null}

      <div className="mt-6">
        {controller.paso === 'direccion' ? (
          <Card padding="lg">
            <AddressStep
              addresses={controller.addresses}
              isLoading={controller.addressesLoading}
              isError={controller.addressesError}
              selectedId={controller.direccionId}
              onSelect={controller.setDireccionId}
              onContinue={() => controller.setPaso('pago')}
            />
          </Card>
        ) : null}

        {controller.paso === 'pago' ? (
          <Card padding="lg">
            <PaymentStep
              value={controller.formaPago}
              onChange={controller.setFormaPago}
              onBack={() => controller.setPaso('direccion')}
              onContinue={() => controller.setPaso('resumen')}
            />
          </Card>
        ) : null}

        {controller.paso === 'resumen' ? (
          <SummaryStep
            address={controller.selectedAddress}
            formaPago={controller.formaPago}
            horarioAtencion={controller.horarioAtencion}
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
    </PageContainer>
  )
}
