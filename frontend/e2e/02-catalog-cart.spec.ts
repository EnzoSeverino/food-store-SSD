import { expect, test } from '@playwright/test'

import { loginViaUi, resetE2EState } from './helpers'

test.describe('Flow 2 — Public catalog, filters/allergens, and cart', () => {
  test('filters catalog by allergen, category, and search, then adds customized product to cart with exclusion name', async ({
    page,
    request,
  }) => {
    const seed = await resetE2EState(request)

    await page.goto('/')
    await expect(page.getByText('Bienvenidos a Food Store E2E')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Burger Clasica' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Burger Satay' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Limonada' })).toBeVisible()

    // Exclude allergen "Maní": Burger Satay disappears while Burger Clasica remains.
    await page.getByRole('checkbox', { name: 'Maní' }).check()
    await expect(page.getByRole('heading', { name: 'Burger Satay' })).toBeHidden()
    await expect(page.getByRole('heading', { name: 'Burger Clasica' })).toBeVisible()

    // Filter by category chip "Bebidas".
    await page.getByRole('button', { name: 'Bebidas' }).click()
    await expect(page.getByRole('heading', { name: 'Limonada' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Burger Clasica' })).toBeHidden()

    // Reset filters and search for "Clasica".
    await page.getByRole('button', { name: 'Limpiar' }).click()
    await page.getByLabel('Buscar').fill('Clasica')
    await expect(page.getByRole('heading', { name: 'Burger Clasica' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Limonada' })).toBeHidden()

    // Sign in as client, customize Burger Clasica excluding "Cebolla", and add 2 units.
    await loginViaUi(page, seed.users.client.email, seed.users.client.password)
    await page.goto(`/productos/${seed.productos.burger_clasica.id}`)
    await expect(page.getByRole('heading', { name: 'Burger Clasica' })).toBeVisible()
    await page.getByLabel('Cantidad').fill('2')
    await page.getByRole('checkbox', { name: 'Cebolla' }).check()
    await page.getByRole('button', { name: 'Agregar al carrito' }).click()

    await page.goto('/carrito')
    await expect(page.getByText('Burger Clasica')).toBeVisible()
    await expect(page.getByText('Exclusiones: Cebolla')).toBeVisible()
    await expect(page.getByText(/Subtotal:\s*\$\s*9\.000/)).toBeVisible()

    // Logging out and signing in as another user must not leak the previous cart.
    await page.getByRole('button', { name: 'Cerrar sesión' }).click()
    await expect(page.getByRole('link', { name: 'Mi Perfil' })).toBeHidden()
    const storedCartAfterLogout = await page.evaluate(() =>
      window.localStorage.getItem('food-store-cart'),
    )
    expect(storedCartAfterLogout).toBeNull()

    await loginViaUi(page, seed.users.admin.email, seed.users.admin.password)
    await page.goto('/carrito')
    await expect(page.getByText('Burger Clasica')).toBeHidden()
    await expect(page.getByText('Tu carrito está vacío')).toBeVisible()
  })
})
