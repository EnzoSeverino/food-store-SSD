import { CartSummary } from '@/features/cart'

export function CarritoPage() {
  return (
    <section className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-2xl font-semibold text-slate-900">Mi Carrito</h1>
      <div className="mt-6">
        <CartSummary />
      </div>
    </section>
  )
}
