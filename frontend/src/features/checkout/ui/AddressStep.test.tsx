import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { AddressStep } from './AddressStep'

const useAddressesMock = vi.fn()

vi.mock('@/features/addresses', () => ({
  useAddresses: () => useAddressesMock(),
}))

const addresses = [
  {
    id: 1,
    calle: 'Calle Secundaria',
    numero: '100',
    piso_departamento: null,
    ciudad: 'Ciudad',
    codigo_postal: '1111',
    es_principal: false,
  },
  {
    id: 2,
    calle: 'Av. Siempre Viva',
    numero: '742',
    piso_departamento: '2B',
    ciudad: 'Springfield',
    codigo_postal: '1234',
    es_principal: true,
  },
]

function renderStep(props: Partial<React.ComponentProps<typeof AddressStep>> = {}) {
  return render(
    <MemoryRouter>
      <AddressStep selectedId={null} onSelect={vi.fn()} onContinue={vi.fn()} {...props} />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  useAddressesMock.mockReturnValue({ data: addresses, isLoading: false, isError: false })
})

describe('AddressStep', () => {
  it('renders the user addresses and preselects the default one', async () => {
    const onSelect = vi.fn()
    const { rerender } = renderStep({ onSelect })

    await waitFor(() => expect(onSelect).toHaveBeenCalledWith(2))

    rerender(
      <MemoryRouter>
        <AddressStep selectedId={2} onSelect={onSelect} onContinue={vi.fn()} />
      </MemoryRouter>,
    )

    expect(screen.getByRole('heading', { name: 'Dirección de entrega' })).toBeInTheDocument()
    expect(screen.getByText(/Av. Siempre Viva 742, 2B/)).toBeInTheDocument()
    expect(screen.getByText('Predeterminada')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /Av. Siempre Viva 742/ })).toBeChecked()
    expect(screen.getByRole('radio', { name: /Calle Secundaria 100/ })).not.toBeChecked()
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeEnabled()
  })

  it('allows selecting another address and continuing', async () => {
    const actor = userEvent.setup()
    const onSelect = vi.fn()
    const onContinue = vi.fn()
    renderStep({ selectedId: 2, onSelect, onContinue })

    await actor.click(screen.getByRole('radio', { name: /Calle Secundaria 100/ }))
    expect(onSelect).toHaveBeenCalledWith(1)

    await actor.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(onContinue).toHaveBeenCalledTimes(1)
  })

  it('blocks continuing when there are no saved addresses and links to manage them', () => {
    useAddressesMock.mockReturnValue({ data: [], isLoading: false, isError: false })
    renderStep()

    expect(screen.getByText('No tenés direcciones guardadas.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ir a mis direcciones' })).toHaveAttribute(
      'href',
      '/direcciones',
    )
    expect(screen.queryByRole('button', { name: 'Continuar' })).not.toBeInTheDocument()
  })

  it('shows loading and error states', () => {
    useAddressesMock.mockReturnValue({ data: undefined, isLoading: true, isError: false })
    const { rerender } = renderStep()
    expect(screen.getByText('Cargando direcciones...')).toBeInTheDocument()

    useAddressesMock.mockReturnValue({ data: undefined, isLoading: false, isError: true })
    rerender(
      <MemoryRouter>
        <AddressStep selectedId={null} onSelect={vi.fn()} onContinue={vi.fn()} />
      </MemoryRouter>,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudieron cargar las direcciones')
    expect(screen.queryByRole('button', { name: 'Continuar' })).not.toBeInTheDocument()
  })
})
