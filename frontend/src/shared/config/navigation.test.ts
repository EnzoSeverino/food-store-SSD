import { describe, expect, it } from 'vitest'

import {
  NAV_GROUPS,
  homePathForRoles,
  isItemVisible,
  navGroupsForRoles,
  navItemForPath,
  shellVariantForRoles,
} from '@/shared/config/navigation'
import type { Role } from '@/shared/stores/auth-store'

function labelsFor(roles: Role[]): string[] {
  return navGroupsForRoles(roles).flatMap((group) => group.items.map((item) => item.label))
}

function groupIdsFor(roles: Role[]): string[] {
  return navGroupsForRoles(roles).map((group) => group.id)
}

describe('navigation matrix', () => {
  it('gives CLIENT exactly its four navigation options (Mi Perfil lives in UserMenu)', () => {
    expect(labelsFor(['CLIENT'])).toEqual([
      'Catálogo',
      'Mi Carrito',
      'Mis Pedidos',
      'Mis Direcciones',
    ])
    expect(groupIdsFor(['CLIENT'])).toEqual(['cliente'])
  })

  it('gives STOCK exactly its four options', () => {
    expect(labelsFor(['STOCK'])).toEqual(['Productos', 'Categorías', 'Ingredientes', 'Stock'])
    expect(groupIdsFor(['STOCK'])).toEqual(['gestion'])
  })

  it('gives PEDIDOS only the orders panel', () => {
    expect(labelsFor(['PEDIDOS'])).toEqual(['Panel de Pedidos'])
    expect(groupIdsFor(['PEDIDOS'])).toEqual(['gestion'])
  })

  it('gives ADMIN every option grouped in the three sections', () => {
    expect(labelsFor(['ADMIN'])).toEqual([
      'Catálogo',
      'Mi Carrito',
      'Mis Pedidos',
      'Mis Direcciones',
      'Productos',
      'Categorías',
      'Ingredientes',
      'Stock',
      'Panel de Pedidos',
      'Usuarios',
      'Métricas',
      'Configuración',
    ])
    expect(groupIdsFor(['ADMIN'])).toEqual(['cliente', 'gestion', 'administracion'])
  })

  it('unions roles without duplicates', () => {
    const labels = labelsFor(['CLIENT', 'PEDIDOS'])

    expect(labels).toEqual([
      'Catálogo',
      'Mi Carrito',
      'Mis Pedidos',
      'Mis Direcciones',
      'Panel de Pedidos',
    ])
    expect(new Set(labels).size).toBe(labels.length)
  })

  it('shows no role group for a visitor without roles', () => {
    expect(navGroupsForRoles([])).toEqual([])
  })

  it('keeps the admin-only options out of a multirole union without ADMIN', () => {
    const labels = labelsFor(['CLIENT', 'STOCK', 'PEDIDOS'])

    expect(labels).not.toContain('Usuarios')
    expect(labels).not.toContain('Métricas')
    expect(labels).not.toContain('Configuración')
  })

  it('declares ADMIN explicitly on every shared route', () => {
    const sharedItems = NAV_GROUPS.flatMap((group) => group.items).filter(
      (item) =>
        item.path !== '/admin/usuarios' &&
        item.path !== '/admin/metricas' &&
        item.path !== '/admin/configuracion',
    )

    for (const item of sharedItems) {
      expect(item.roles).toContain('ADMIN')
    }
  })

  it('finds an item by its path', () => {
    expect(navItemForPath('/gestion/stock')?.label).toBe('Stock')
    expect(navItemForPath('/ruta-inexistente')).toBeUndefined()
  })

  it('checks visibility per item', () => {
    const carrito = navItemForPath('/carrito')

    expect(carrito).toBeDefined()
    expect(isItemVisible(carrito!, ['CLIENT'])).toBe(true)
    expect(isItemVisible(carrito!, ['ADMIN'])).toBe(true)
    expect(isItemVisible(carrito!, ['STOCK'])).toBe(false)
  })
})

describe('homePathForRoles', () => {
  it('falls back to the catalog without roles', () => {
    expect(homePathForRoles([])).toBe('/')
  })

  it('maps each single role to its home', () => {
    expect(homePathForRoles(['CLIENT'])).toBe('/')
    expect(homePathForRoles(['PEDIDOS'])).toBe('/gestion/pedidos')
    expect(homePathForRoles(['STOCK'])).toBe('/gestion/productos')
    expect(homePathForRoles(['ADMIN'])).toBe('/admin/metricas')
  })

  it('applies the ADMIN > STOCK > PEDIDOS > CLIENT priority', () => {
    expect(homePathForRoles(['CLIENT', 'PEDIDOS'])).toBe('/gestion/pedidos')
    expect(homePathForRoles(['PEDIDOS', 'STOCK'])).toBe('/gestion/productos')
    expect(homePathForRoles(['STOCK', 'ADMIN'])).toBe('/admin/metricas')
    expect(homePathForRoles(['CLIENT', 'STOCK', 'PEDIDOS', 'ADMIN'])).toBe('/admin/metricas')
  })
})

describe('shellVariantForRoles', () => {
  it('uses topbar for anonymous and pure CLIENT sessions', () => {
    expect(shellVariantForRoles([])).toBe('topbar')
    expect(shellVariantForRoles(['CLIENT'])).toBe('topbar')
  })

  it('uses sidebar for STOCK, PEDIDOS, ADMIN and mixed sessions', () => {
    expect(shellVariantForRoles(['STOCK'])).toBe('sidebar')
    expect(shellVariantForRoles(['PEDIDOS'])).toBe('sidebar')
    expect(shellVariantForRoles(['ADMIN'])).toBe('sidebar')
    expect(shellVariantForRoles(['CLIENT', 'PEDIDOS'])).toBe('sidebar')
  })
})
