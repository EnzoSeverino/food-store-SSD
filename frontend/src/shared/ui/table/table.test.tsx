import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from './table'

describe('Table', () => {
  it('renders column headers with scope="col" by default', () => {
    render(
      <Table aria-label="Productos">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Nombre</TableHeaderCell>
            <TableHeaderCell>Precio</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          <TableRow>
            <TableCell>Milanesa</TableCell>
            <TableCell>$1250</TableCell>
          </TableRow>
        </TableBody>
      </Table>,
    )

    expect(screen.getByRole('columnheader', { name: 'Nombre' })).toHaveAttribute('scope', 'col')
    expect(screen.getByRole('columnheader', { name: 'Precio' })).toHaveAttribute('scope', 'col')
    expect(screen.getByRole('cell', { name: 'Milanesa' })).toBeInTheDocument()
  })
})
