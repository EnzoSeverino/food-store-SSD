import { expect, test } from '@playwright/test'

import { API_BASE, apiLogin, resetE2EState } from './helpers'

test.describe('Flow 1 — Auth, HttpOnly refresh, and account deactivation', () => {
  test('registers, hydrates via HttpOnly refresh on reload, logs out, and blocks deactivated accounts immediately', async ({
    page,
    request,
  }) => {
    const seed = await resetE2EState(request)
    const uniqueEmail = 'nuevo.cliente@example.com'

    await page.goto('/register')
    await page.getByLabel('Nombre').fill('Lucia')
    await page.getByLabel('Apellido').fill('Gomez')
    await page.getByLabel('Email').fill(uniqueEmail)
    await page.getByLabel('Contraseña', { exact: true }).fill('ClienteSegura123!')
    await page.getByRole('button', { name: 'Crear cuenta' }).click()

    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByRole('link', { name: 'Mi Perfil' })).toBeVisible()

    // Tokens must live only in memory, never in legacy localStorage.
    const legacyAuth = await page.evaluate(() => window.localStorage.getItem('food-store-auth'))
    expect(legacyAuth).toBeNull()

    // Reloading on a protected route rehydrates seamlessly via the HttpOnly refresh cookie.
    await page.goto('/perfil')
    await expect(page.getByRole('heading', { name: 'Mi perfil' })).toBeVisible()
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Mi perfil' })).toBeVisible()
    await expect(page).toHaveURL(/\/perfil$/)

    // Logout clears session, returns home, and blocks /perfil.
    await page.getByRole('button', { name: 'Cerrar sesión' }).click()
    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByRole('link', { name: 'Mi Perfil' })).toBeHidden()
    await page.goto('/perfil')
    await expect(page).toHaveURL(/\/login$/)

    // Login back as the newly created user, then deactivate the account as ADMIN.
    const userToken = await apiLogin(request, uniqueEmail, 'ClienteSegura123!')
    await page.getByLabel('Email').fill(uniqueEmail)
    await page.getByLabel('Contraseña', { exact: true }).fill('ClienteSegura123!')
    await page.getByRole('button', { name: 'Iniciar sesión' }).click()
    await expect(page).toHaveURL(/\/perfil$/)

    const adminToken = await apiLogin(request, seed.users.admin.email, seed.users.admin.password)
    const usersResp = await request.get(
      `${API_BASE}/admin/usuarios?busqueda=${encodeURIComponent(uniqueEmail)}`,
      {
        headers: { Authorization: `Bearer ${adminToken}` },
      },
    )
    expect(usersResp.ok()).toBe(true)
    const usersList = (await usersResp.json()) as { items: Array<{ id: number; email: string }> }
    const createdUser = usersList.items.find((item) => item.email === uniqueEmail)
    expect(createdUser).toBeDefined()

    const deactivateResp = await request.patch(
      `${API_BASE}/admin/usuarios/${createdUser!.id}/estado`,
      {
        headers: { Authorization: `Bearer ${adminToken}` },
        data: { activo: false },
      },
    )
    expect(deactivateResp.ok()).toBe(true)

    // Existing access token is rejected immediately on protected routes.
    const meWithOldToken = await request.get(`${API_BASE}/auth/me`, {
      headers: { Authorization: `Bearer ${userToken}` },
    })
    expect([401, 403]).toContain(meWithOldToken.status())

    // Reloading in the browser cannot rehydrate via /auth/refresh and redirects to /login.
    await page.reload()
    await expect(page).toHaveURL(/\/login$/)

    // Re-login attempt shows an error banner for the deactivated account.
    await page.getByLabel('Email').fill(uniqueEmail)
    await page.getByLabel('Contraseña', { exact: true }).fill('ClienteSegura123!')
    await page.getByRole('button', { name: 'Iniciar sesión' }).click()
    await expect(page).toHaveURL(/\/login$/)
    await expect(page.getByRole('alert')).toBeVisible()
  })
})
