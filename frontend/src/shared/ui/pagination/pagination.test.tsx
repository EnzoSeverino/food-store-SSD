import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { Pagination } from './pagination'

describe('Pagination', () => {
  it('navigates forward and backward and disables buttons at bounds', async () => {
    const user = userEvent.setup()
    const onPageChange = vi.fn()
    const { rerender } = render(
      <Pagination total={25} skip={0} limit={10} onPageChange={onPageChange} itemLabel="pedidos" />,
    )

    expect(screen.getByText('Total: 25 pedidos')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    expect(onPageChange).toHaveBeenCalledWith(10)

    rerender(
      <Pagination
        total={25}
        skip={20}
        limit={10}
        onPageChange={onPageChange}
        itemLabel="pedidos"
      />,
    )
    expect(screen.getByRole('button', { name: 'Siguiente' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Anterior' }))
    expect(onPageChange).toHaveBeenCalledWith(10)
  })
})
