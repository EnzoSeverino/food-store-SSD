import type { CategoryTreeNode } from '@/shared/api'
import { Button } from '@/shared/ui'

export interface CategoryTreeProps {
  nodes: CategoryTreeNode[]
  onEdit: (node: CategoryTreeNode) => void
  onDelete: (node: CategoryTreeNode) => void
  onAddChild: (node: CategoryTreeNode) => void
}

function TreeNodes({ nodes, onEdit, onDelete, onAddChild, depth }: CategoryTreeProps & { depth: number }) {
  if (nodes.length === 0) return null
  return (
    <ul className={depth === 0 ? 'space-y-2' : 'mt-2 space-y-2 border-l border-slate-200 pl-4'}>
      {nodes.map((node) => (
        <li key={node.id}>
          <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-slate-900">{node.nombre}</p>
              {node.padre_id === null ? (
                <p className="text-xs text-slate-500">Raíz</p>
              ) : null}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button size="sm" variant="secondary" onClick={() => onAddChild(node)} aria-label={`Agregar subcategoría a ${node.nombre}`}>
                Agregar subcategoría
              </Button>
              <Button size="sm" variant="ghost" onClick={() => onEdit(node)} aria-label={`Editar ${node.nombre}`}>
                Editar
              </Button>
              <Button size="sm" variant="danger" onClick={() => onDelete(node)} aria-label={`Eliminar ${node.nombre}`}>
                Eliminar
              </Button>
            </div>
          </div>
          {node.subcategories.length > 0 ? (
            <TreeNodes nodes={node.subcategories} onEdit={onEdit} onDelete={onDelete} onAddChild={onAddChild} depth={depth + 1} />
          ) : null}
        </li>
      ))}
    </ul>
  )
}

export function CategoryTree({ nodes, onEdit, onDelete, onAddChild }: CategoryTreeProps) {
  if (nodes.length === 0) {
    return <p className="text-sm text-slate-600">No hay categorías todavía.</p>
  }
  return <TreeNodes nodes={nodes} onEdit={onEdit} onDelete={onDelete} onAddChild={onAddChild} depth={0} />
}
