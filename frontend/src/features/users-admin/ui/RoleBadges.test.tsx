import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { RoleBadges } from './RoleBadges'

describe('RoleBadges', () => {
  it('renders role badges in canonical order regardless of input order', () => {
    render(<RoleBadges roles={['CLIENT', 'STOCK', 'PEDIDOS', 'ADMIN']} />)

    const list = screen.getByRole('list', { name: 'Roles del usuario' })
    const items = within(list)
      .getAllByRole('listitem')
      .map((item) => item.textContent)

    expect(items).toEqual(['Administrador', 'Pedidos', 'Stock', 'Cliente'])
  })
})
