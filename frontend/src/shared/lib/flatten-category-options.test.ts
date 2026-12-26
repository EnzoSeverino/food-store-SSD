import { describe, expect, it } from 'vitest'

import type { CategoryTreeNode } from '@/shared/api'

import { flattenCategoryOptions } from './flatten-category-options'

const TREE: CategoryTreeNode[] = [
  {
    id: 1,
    nombre: 'Comidas',
    padre_id: null,
    subcategories: [
      {
        id: 2,
        nombre: 'Hamburguesas',
        padre_id: 1,
        subcategories: [
          { id: 3, nombre: 'Dobles', padre_id: 2, subcategories: [] },
        ],
      },
    ],
  },
  {
    id: 4,
    nombre: 'Bebidas',
    padre_id: null,
    subcategories: [],
  },
]

describe('flattenCategoryOptions', () => {
  it('flattens a tree preserving depth and default separator', () => {
    expect(flattenCategoryOptions(TREE)).toEqual([
      { id: 1, label: 'Comidas', depth: 0 },
      { id: 2, label: '\u00A0\u00A0— Hamburguesas', depth: 1 },
      { id: 3, label: '\u00A0\u00A0\u00A0\u00A0— Dobles', depth: 2 },
      { id: 4, label: 'Bebidas', depth: 0 },
    ])
  })

  it('supports a custom separator', () => {
    const result = flattenCategoryOptions(TREE, { separator: '- ' })
    expect(result[1]).toEqual({ id: 2, label: '\u00A0\u00A0- Hamburguesas', depth: 1 })
  })
})
