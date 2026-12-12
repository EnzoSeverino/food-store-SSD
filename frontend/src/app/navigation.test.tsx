import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  RouterProvider,
  UNSAFE_createMemoryHistory,
  UNSAFE_createRouter,
} from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import { routes } from '@/app/router'

async function createRouterAt(initialPath: string) {
  const history = UNSAFE_createMemoryHistory({ initialEntries: [initialPath] })
  const router = UNSAFE_createRouter({ routes, history })

  await act(async () => {
    await router.initialize()
  })

  render(<RouterProvider router={router} />)
  await screen.findByRole('banner')

  return { history, router }
}

describe('client-side navigation', () => {
  it('navigates on internal links, advances the history index and goes back', async () => {
    const user = userEvent.setup()
    const { history, router } = await createRouterAt('/')

    expect(router.state.location.pathname).toBe('/')
    expect(history.index).toBe(0)

    await user.click(screen.getByRole('link', { name: 'Crear cuenta' }))

    expect(router.state.location.pathname).toBe('/register')
    expect(history.index).toBe(1)

    await act(async () => {
      await router.navigate(-1)
    })

    expect(router.state.location.pathname).toBe('/')
    expect(history.index).toBe(0)
  })
})
