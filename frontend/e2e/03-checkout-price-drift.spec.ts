import { expect, test } from '@playwright/test'

import { API_BASE, apiLogin, createAddressViaApi, loginViaUi, resetE2EState } from './helpers'

test.describe('Flow 3 — Checkout, pre-checkout price drift, and order confirmation', () => {
  test('detects real price drift before confirming an EFECTIVO order and clears the cart', async ({
    page,
    request,
  }) => {
    const seed = await resetE2EState(request)
    const clientToken = await apiLogin(request, seed.users.client.email, seed.users.client.password)
    const adminToken = await apiLogin(request, seed.users.admin.email, seed.users.admin.password)
    await createAddressViaApi(request, clientToken)

    await loginViaUi(page, seed.users.client.email, seed.users.client.password)
    await page.goto(`/productos/${seed.productos.burger_clasica.id}`)
    await page.getByLabel('Cantidad').fill('1')
    await page.getByRole('button', { name: 'Agregar al carrito' }).click()

    await page.goto('/checkout')
    await expect(page.getByRole('heading', { name: 'Dirección de entrega' })).toBeVisible()
    await expect(page.getByText(/Av\. Corrientes 1234/)).toBeVisible()
    await page.getByRole('button', { name: 'Continuar' }).click()

    await expect(page.getByRole('heading', { name: 'Forma de pago' })).toBeVisible()
    await page.getByRole('radio', { name: 'Efectivo' }).check()

    // Change product price on the real backend before running pre-checkout validation.
    const productResp = await request.get(
      `${API_BASE}/gestion/productos/${seed.productos.burger_clasica.id}`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    )
    expect(productResp.ok()).toBe(true)
    const product = (await productResp.json()) as {
      nombre: string
      descripcion: string
      imagen_url: string
      disponible: boolean
    }
    const updateResp = await request.put(
      `${API_BASE}/productos/${seed.productos.burger_clasica.id}`,
      {
        headers: { Authorization: `Bearer ${adminToken}` },
        data: {
          nombre: product.nombre,
          descripcion: product.descripcion,
          imagen_url: product.imagen_url,
          precio_base: 4900,
          disponible: product.disponible,
        },
      },
    )
    expect(updateResp.ok()).toBe(true)

    await page.getByRole('button', { name: 'Continuar' }).click()

    // Pre-checkout detects the price drift and asks the user to accept the updated price.
    await expect(page.getByRole('heading', { name: 'Cambios de precio' })).toBeVisible()
    const driftList = page.getByRole('list', { name: 'Cambios de precio' })
    await expect(driftList.getByText(/4\.500/)).toBeVisible()
    await expect(driftList.getByText(/4\.900/)).toBeVisible()

    await page.getByRole('button', { name: 'Aceptar nuevos precios' }).click()
    await expect(page.getByRole('heading', { name: 'Cambios de precio' })).toBeHidden()

    await page.getByRole('button', { name: 'Confirmar pedido' }).click()

    await expect(page.getByRole('heading', { name: 'Pedido confirmado' })).toBeVisible()
    // EFECTIVO orders are auto-confirmed immediately and never display "Ir a pagar".
    await expect(page.getByText('Confirmado', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Ir a pagar' })).toBeHidden()

    await page.goto('/pedidos')
    await expect(page.getByText('#1')).toBeVisible()

    await page.goto('/carrito')
    await expect(page.getByText('Tu carrito está vacío.')).toBeVisible()
  })
})
