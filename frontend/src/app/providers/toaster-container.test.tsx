import { act, render, screen } from '@testing-library/react'
import { createMemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'

import { AppProviders } from '@/app/providers/app-providers'
import { createQueryClient } from '@/app/providers/query-client'
import { routes } from '@/app/router'
import { useUiStore } from '@/shared/stores/ui-store'
import { resetStores } from '@/test/reset-stores'

beforeEach(() => {
  resetStores()
})

describe('ToasterContainer', () => {
  it('renders a toast pushed to the store inside the app shell', async () => {
    const router = createMemoryRouter(routes, { initialEntries: ['/'] })

    render(<AppProviders router={router} queryClient={createQueryClient()} />)

    act(() => {
      useUiStore.getState().pushToast({ message: 'Pedido creado', variant: 'success' })
    })

    expect(await screen.findByRole('status')).toHaveTextContent('Pedido creado')
  })
})
