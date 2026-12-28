import { expect, test } from '@playwright/test'

import {
  apiLogin,
  createAddressViaApi,
  createOrderViaApi,
  loginViaUi,
  resetE2EState,
} from './helpers'

test.describe('Flow 5 — Order FSM panel and Admin console', () => {
  test('advances an auto-confirmed EFECTIVO order through the full FSM and exercises admin users, metrics, and config', async ({
    page,
    request,
  }) => {
    const seed = await resetE2EState(request)
    const clientToken = await apiLogin(request, seed.users.client.email, seed.users.client.password)
    const address = await createAddressViaApi(request, clientToken)
    const order = await createOrderViaApi(request, clientToken, {
      direccionId: address.id,
      formaPagoCodigo: 'EFECTIVO',
      productoId: seed.productos.burger_clasica.id,
      cantidad: 1,
    })
    expect(order.estado_codigo).toBe('CONFIRMADO')

    await loginViaUi(page, seed.users.admin.email, seed.users.admin.password)

    // Advance EFECTIVO order from CONFIRMADO through ENTREGADO.
    await page.goto('/gestion/pedidos')
    await page.getByRole('button', { name: `Ver detalle del pedido #${order.id}` }).click()

    for (const actionLabel of ['Iniciar preparación', 'Marcar en camino', 'Marcar entregado']) {
      await page.getByRole('button', { name: actionLabel }).click()
      await page.getByRole('button', { name: 'Confirmar', exact: true }).click()
      await expect(page.getByRole('button', { name: actionLabel })).toBeHidden()
    }

    const detailSection = page.getByRole('region', { name: 'Detalle del pedido seleccionado' })
    await expect(detailSection.getByText('Entregado').first()).toBeVisible()

    // Admin users panel lists seeded accounts and supports filtering.
    await page.goto('/admin/usuarios')
    await expect(page.getByRole('heading', { name: 'Usuarios' })).toBeVisible()
    await expect(page.getByText(seed.users.client.email)).toBeVisible()
    await page.getByLabel('Buscar usuario').fill(seed.users.pedidos.email)
    await expect(page.getByText(seed.users.pedidos.email)).toBeVisible()
    await expect(page.getByText(seed.users.client.email)).toBeHidden()

    // Admin metrics reflects the confirmed/delivered order ($4.500 + $500 = $5.000).
    await page.goto('/admin/metricas')
    await expect(page.getByRole('heading', { name: 'Métricas' })).toBeVisible()
    await expect(
      page.getByRole('region', { name: 'Indicadores del período' }).getByText(/5\.000/),
    ).toBeVisible()

    // Admin configuration updates mensaje_sistema and propagates to the public storefront.
    await page.goto('/admin/configuracion')
    await expect(page.getByRole('heading', { name: 'Configuración' })).toBeVisible()
    await page.getByLabel('Mensaje del sistema').fill('Horario especial E2E')
    await page.getByRole('button', { name: 'Guardar cambios' }).click()
    await expect(page.getByText('Configuración guardada.')).toBeVisible()

    await page.goto('/')
    await expect(page.getByText('Horario especial E2E')).toBeVisible()
  })
})
