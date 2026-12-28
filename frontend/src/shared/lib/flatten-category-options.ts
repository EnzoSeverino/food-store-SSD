import type { CategoryTreeNode } from '@/shared/api'

export interface CategoryOption {
  id: number
  label: string
  depth: number
}

export interface FlattenCategoryOptionsConfig {
  separator?: string
}

function collectOptions(
  nodes: readonly CategoryTreeNode[],
  depth: number,
  separator: string,
  acc: CategoryOption[],
): void {
  for (const node of nodes) {
    const prefix = depth > 0 ? `${'\u00A0\u00A0'.repeat(depth)}${separator}` : ''
    acc.push({ id: node.id, label: `${prefix}${node.nombre}`, depth })
    if (node.subcategories.length > 0) {
      collectOptions(node.subcategories, depth + 1, separator, acc)
    }
  }
}

export function flattenCategoryOptions(
  nodes: readonly CategoryTreeNode[],
  config: FlattenCategoryOptionsConfig = {},
): CategoryOption[] {
  const { separator = '— ' } = config
  const acc: CategoryOption[] = []
  collectOptions(nodes, 0, separator, acc)
  return acc
}
