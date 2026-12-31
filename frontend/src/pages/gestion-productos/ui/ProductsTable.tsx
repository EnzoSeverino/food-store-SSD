import { Pencil, Trash2 } from 'lucide-react'

import type { ManagementProductSummary } from '@/features/products'
import { cn, formatPrice } from '@/shared/lib'
import {
  Badge,
  Button,
  ProductThumbnail,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@/shared/ui'

export interface ProductsTableProps {
  items: ManagementProductSummary[]
  onEdit: (product: ManagementProductSummary) => void
  onDelete: (product: ManagementProductSummary) => void
}

export function ProductsTable({ items, onEdit, onDelete }: ProductsTableProps) {
  return (
    <Table>
      <TableHead>
        <TableRow className="hover:bg-transparent">
          <TableHeaderCell>Producto</TableHeaderCell>
          <TableHeaderCell>Precio</TableHeaderCell>
          <TableHeaderCell>Stock</TableHeaderCell>
          <TableHeaderCell>Estado</TableHeaderCell>
          <TableHeaderCell className="text-right">Acciones</TableHeaderCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {items.map((product) => {
          const isDeleted = Boolean(product.deleted_at)
          return (
            <TableRow
              key={product.id}
              className={cn(isDeleted && 'bg-surface-muted/60 text-ink-muted')}
            >
              <TableCell>
                <div className="flex items-center gap-3">
                  <ProductThumbnail src={product.imagen_url} name={product.nombre} />
                  <div className="min-w-0">
                    <div className="truncate font-medium text-ink">{product.nombre}</div>
                    <div className="max-w-[200px] truncate text-xs text-ink-muted sm:max-w-xs lg:max-w-md">
                      {product.descripcion}
                    </div>
                  </div>
                </div>
              </TableCell>
              <TableCell className="font-medium tabular-nums">
                {formatPrice(product.precio_base)}
              </TableCell>
              <TableCell
                className={cn(
                  'tabular-nums',
                  product.stock_cantidad <= 0 && 'font-semibold text-danger-700',
                )}
              >
                {product.stock_cantidad}
              </TableCell>
              <TableCell>
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant={product.disponible ? 'success' : 'neutral'}>
                    {product.disponible ? 'Disponible' : 'No disponible'}
                  </Badge>
                  {isDeleted ? <Badge variant="error">Eliminado</Badge> : null}
                </div>
              </TableCell>
              <TableCell className="text-right">
                <div className="inline-flex items-center gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => onEdit(product)}
                    aria-label={`Editar ${product.nombre}`}
                    disabled={isDeleted}
                  >
                    <Pencil className="size-4" aria-hidden="true" />
                    <span className="sr-only">Editar</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-danger-700 hover:bg-danger-50 hover:text-danger-800"
                    onClick={() => onDelete(product)}
                    aria-label={`Eliminar ${product.nombre}`}
                    disabled={isDeleted}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                    <span className="sr-only">Eliminar</span>
                  </Button>
                </div>
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
