import { screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const { createBrowserRouterSpy } = vi.hoisted(() => ({ createBrowserRouterSpy: vi.fn() }))

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>()

  return {
    ...actual,
    createBrowserRouter: (...args: Parameters<typeof actual.createBrowserRouter>) => {
      createBrowserRouterSpy(...args)
      return actual.createBrowserRouter(...args)
    },
  }
})

const { bootstrap } = await import('@/app/bootstrap')

function mountRoot(): HTMLElement {
  const container = document.createElement('div')
  container.id = 'root'
  document.body.appendChild(container)
  return container
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('bootstrap', () => {
  it('renders the config error and does not create the router when the env is invalid', async () => {
    mountRoot()

    bootstrap({
      ok: false,
      variable: 'VITE_API_BASE_URL',
      reason: 'La variable VITE_API_BASE_URL es obligatoria.',
    })

    expect(await screen.findByText('VITE_API_BASE_URL')).toBeInTheDocument()
    expect(screen.getByText('Configuración inválida')).toBeInTheDocument()
    expect(createBrowserRouterSpy).not.toHaveBeenCalled()
  })

  it('mounts the app router when the env is valid', async () => {
    mountRoot()

    bootstrap({ ok: true, env: { apiBaseUrl: 'http://localhost:8000/api/v1' } })

    expect(await screen.findByRole('banner')).toBeInTheDocument()
    expect(createBrowserRouterSpy).toHaveBeenCalledTimes(1)
  })
})
