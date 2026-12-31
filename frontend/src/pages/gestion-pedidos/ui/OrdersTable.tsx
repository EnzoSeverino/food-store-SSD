import { PedidoEstadoBadge, formatOrderDate } from '@/features/order-visibility'
import type { PedidoListItem } from '@/shared/api'
import { cn, formatPrice } from '@/shared/lib'
import {
  Button,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@/shared/ui'

export interface OrdersTableProps {
  items: PedidoListItem[]
  selectedPedidoId: number | null
  onSelectPedido: (pedidoId: number) => void
}

export function OrdersTable({ items, selectedPedidoId, onSelectPedido }: OrdersTableProps) {
  return (
    <Table>
      <TableHead>
        <TableRow className="hover:bg-transparent">
          <TableHeaderCell>Pedido</TableHeaderCell>
          <TableHeaderCell>Fecha</TableHeaderCell>
          <TableHeaderCell>Cliente</TableHeaderCell>
          <TableHeaderCell>Estado</TableHeaderCell>
          <TableHeaderCell>Productos</TableHeaderCell>
          <TableHeaderCell>Total</TableHeaderCell>
          <TableHeaderCell className="text-right">Acciones</TableHeaderCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {items.map((pedido) => {
          const isSelected = selectedPedidoId === pedido.id
          return (
            <TableRow
              key={pedido.id}
              data-selected={isSelected ? 'true' : undefined}
              className={cn(isSelected && 'bg-brand-50/50 hover:bg-brand-50/70')}
            >
              <TableCell className="font-medium tabular-nums">#{pedido.id}</TableCell>
              <TableCell className="tabular-nums text-ink-muted">
                <time dateTime={pedido.created_at}>{formatOrderDate(pedido.created_at)}</time>
              </TableCell>
              <TableCell className="text-ink-muted">{pedido.cliente_nombre}</TableCell>
              <TableCell>
                <PedidoEstadoBadge estado={pedido.estado_codigo} />
              </TableCell>
              <TableCell className="tabular-nums text-ink-muted">{pedido.cantidad_items}</TableCell>
              <TableCell className="font-semibold tabular-nums">
                {formatPrice(pedido.total)}
              </TableCell>
              <TableCell className="text-right">
                <Button
                  type="button"
                  variant={isSelected ? 'primary' : 'secondary'}
                  size="sm"
                  aria-label={`Ver detalle del pedido #${pedido.id}`}
                  onClick={() => onSelectPedido(pedido.id)}
                >
                  Ver detalle
                </Button>
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
