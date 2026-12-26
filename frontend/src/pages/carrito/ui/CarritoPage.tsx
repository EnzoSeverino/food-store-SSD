import { CartSummary } from '@/features/cart'
import { PageContainer } from '@/shared/ui'

export function CarritoPage() {
  return (
    <PageContainer size="xl">
      <div className="flex flex-col gap-1.5">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Mi Carrito
        </h1>
        <p className="text-sm text-ink-muted">
          Revisá las cantidades y personalizaciones antes de finalizar tu pedido.
        </p>
      </div>
      <div className="mt-6">
        <CartSummary layout="page" />
      </div>
    </PageContainer>
  )
}
