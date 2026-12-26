import { Folder, FolderTree, Pencil, Plus, Trash2 } from 'lucide-react'

import type { CategoryTreeNode } from '@/shared/api'
import { cn } from '@/shared/lib/cn'
import { Badge, Button, EmptyState } from '@/shared/ui'

export interface CategoryTreeProps {
  nodes: CategoryTreeNode[]
  selectedId?: number | null
  onEdit: (node: CategoryTreeNode) => void
  onDelete: (node: CategoryTreeNode) => void
  onAddChild: (node: CategoryTreeNode) => void
}

function TreeNodes({
  nodes,
  selectedId,
  onEdit,
  onDelete,
  onAddChild,
  depth,
}: CategoryTreeProps & { depth: number }) {
  if (nodes.length === 0) return null
  return (
    <ul
      className={depth === 0 ? 'space-y-2.5' : 'mt-2 ml-4 space-y-2 border-l-2 border-border pl-4'}
    >
      {nodes.map((node) => {
        const isRoot = node.padre_id === null
        const isSelected = selectedId === node.id
        const childCount = node.subcategories.length

        return (
          <li key={node.id}>
            <div
              className={cn(
                'flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-surface px-3.5 py-3 transition-colors',
                isSelected
                  ? 'border-brand-600 bg-brand-50/40 ring-1 ring-brand-600'
                  : 'border-border hover:border-border-strong',
              )}
            >
              <div className="flex min-w-0 items-center gap-3">
                <div
                  className={cn(
                    'flex size-9 shrink-0 items-center justify-center rounded-lg',
                    isRoot ? 'bg-surface-warm text-brand-700' : 'bg-surface-muted text-ink-muted',
                  )}
                  aria-hidden="true"
                >
                  {isRoot ? <FolderTree className="size-4" /> : <Folder className="size-4" />}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate font-medium text-ink">{node.nombre}</p>
                    {isRoot ? <Badge variant="brand">Raíz</Badge> : null}
                    {childCount > 0 ? (
                      <Badge variant="neutral">
                        {childCount} {childCount === 1 ? 'subcategoría' : 'subcategorías'}
                      </Badge>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => onAddChild(node)}
                  aria-label={`Agregar subcategoría a ${node.nombre}`}
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Subcategoría</span>
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => onEdit(node)}
                  aria-label={`Editar ${node.nombre}`}
                >
                  <Pencil className="size-3.5" aria-hidden="true" />
                  <span className="sr-only">Editar</span>
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-danger-700 hover:bg-danger-50 hover:text-danger-800"
                  onClick={() => onDelete(node)}
                  aria-label={`Eliminar ${node.nombre}`}
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                  <span className="sr-only">Eliminar</span>
                </Button>
              </div>
            </div>

            {node.subcategories.length > 0 ? (
              <TreeNodes
                nodes={node.subcategories}
                selectedId={selectedId}
                onEdit={onEdit}
                onDelete={onDelete}
                onAddChild={onAddChild}
                depth={depth + 1}
              />
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}

export function CategoryTree({
  nodes,
  selectedId = null,
  onEdit,
  onDelete,
  onAddChild,
}: CategoryTreeProps) {
  if (nodes.length === 0) {
    return (
      <EmptyState
        icon={<FolderTree className="size-10" />}
        title="No hay categorías todavía."
        description="Creá una categoría raíz para empezar a organizar el catálogo."
      />
    )
  }
  return (
    <TreeNodes
      nodes={nodes}
      selectedId={selectedId}
      onEdit={onEdit}
      onDelete={onDelete}
      onAddChild={onAddChild}
      depth={0}
    />
  )
}
