import { ReceiptText } from 'lucide-react'
import { useId, useState } from 'react'
import { Link } from 'react-router-dom'

import { PedidoEstadoBadge, formatOrderDate, usePedidos } from '@/features/order-visibility'
import {
  errorMessageFor,
  toApiError,
  type EstadoPedidoCodigo,
  type PedidoListParams,
} from '@/shared/api'
import { cn, ESTADO_LABELS, formatPrice } from '@/shared/lib'
import {
  Alert,
  EmptyState,
  PageContainer,
  Pagination,
  Select,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@/shared/ui'

const PAGE_SIZE = 10

const ESTADO_TABS: ReadonlyArray<{ value: EstadoPedidoCodigo | ''; label: string }> = [
  { value: '', label: 'Todos' },
  ...(Object.entries(ESTADO_LABELS) as Array<[EstadoPedidoCodigo, string]>).map(
    ([value, label]) => ({ value, label }),
  ),
]

export function PedidosPage() {
  const estadoId = useId()
  const [estado, setEstado] = useState<EstadoPedidoCodigo | ''>('')
  const [skip, setSkip] = useState(0)

  const params: PedidoListParams = { skip, limit: PAGE_SIZE }
  if (estado) {
    params.estado = estado
  }

  const { data, isLoading, isError, error } = usePedidos(params)
  const items = data?.items ?? []
  const total = data?.total ?? 0

  function handleEstadoChange(value: string) {
    setEstado(value as EstadoPedidoCodigo | '')
    setSkip(0)
  }

  return (
    <PageContainer size="lg">
      <div className="flex flex-col gap-1.5">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Mis pedidos
        </h1>
        <p className="text-sm text-ink-muted">
          Revisá tus pedidos y seguí el estado de cada uno.
        </p>
      </div>

      {/* Underline tabs sincronizados con <Select label="Estado"> */}
      <div className="-mx-4 mt-6 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <div
          role="tablist"
          aria-label="Filtrar pedidos por estado"
          className="flex min-w-max items-center gap-6 border-b border-border"
        >
          {ESTADO_TABS.map((tab) => {
            const isActive = estado === tab.value
            return (
              <button
                key={tab.value || 'TODOS'}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => handleEstadoChange(tab.value)}
                className={cn(
                  'shrink-0 whitespace-nowrap border-b-2 pb-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                  isActive
                    ? 'border-brand-600 text-brand-600'
                    : 'border-transparent text-ink-muted hover:text-ink',
                )}
              >
                {tab.label}
              </button>
            )
          })}
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-end gap-3">
        <div className="w-56">
          <Select
            id={estadoId}
            label="Estado"
            value={estado}
            onChange={(event) => handleEstadoChange(event.target.value)}
          >
            <option value="">Todos</option>
            {Object.entries(ESTADO_LABELS).map(([codigo, label]) => (
              <option key={codigo} value={codigo}>
                {label}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <div className="mt-6">
        {isLoading ? (
          <div aria-busy="true" className="space-y-3">
            <p role="status" className="text-sm text-ink-muted">
              Cargando pedidos...
            </p>
            <Skeleton className="h-14 w-full rounded-xl" />
            <Skeleton className="h-14 w-full rounded-xl" />
            <Skeleton className="h-14 w-full rounded-xl" />
          </div>
        ) : null}

        {!isLoading && isError ? (
          <Alert variant="error">{errorMessageFor(toApiError(error)).message}</Alert>
        ) : null}

        {!isLoading && !isError && data ? (
          <div className="space-y-4">
            {items.length === 0 ? (
              <EmptyState
                icon={<ReceiptText className="size-10" />}
                title="No hay pedidos para mostrar."
                description="Cuando realices un pedido, vas a poder seguir su estado desde acá."
              />
            ) : (
              <Table>
                <TableHead>
                  <TableRow className="hover:bg-transparent">
                    <TableHeaderCell>Pedido</TableHeaderCell>
                    <TableHeaderCell>Fecha</TableHeaderCell>
                    <TableHeaderCell>Estado</TableHeaderCell>
                    <TableHeaderCell>Productos</TableHeaderCell>
                    <TableHeaderCell>Total</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {items.map((pedido) => (
                    <TableRow key={pedido.id}>
                      <TableCell className="font-medium tabular-nums">
                        <Link
                          to={`/pedidos/${pedido.id}`}
                          className="text-brand-700 hover:text-brand-800 hover:underline"
                        >
                          Pedido #{pedido.id}
                        </Link>
                      </TableCell>
                      <TableCell className="tabular-nums text-ink-muted">
                        <time dateTime={pedido.created_at}>
                          {formatOrderDate(pedido.created_at)}
                        </time>
                      </TableCell>
                      <TableCell>
                        <PedidoEstadoBadge estado={pedido.estado_codigo} />
                      </TableCell>
                      <TableCell className="tabular-nums text-ink-muted">
                        {pedido.cantidad_items}
                      </TableCell>
                      <TableCell className="font-semibold tabular-nums">
                        {formatPrice(pedido.total)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}

            <Pagination
              total={total}
              skip={skip}
              limit={PAGE_SIZE}
              onPageChange={setSkip}
              itemLabel="pedidos"
            />
          </div>
        ) : null}
      </div>
    </PageContainer>
  )
}
