import { expect, test } from '@playwright/test'

import {
  API_BASE,
  API_ORIGIN,
  apiLogin,
  createAddressViaApi,
  createOrderViaApi,
  getManagementProductStock,
  loginViaUi,
  resetE2EState,
  signMercadoPagoWebhook,
} from './helpers'

test.describe('Flow 4 — Payments (EFECTIVO confirmation & MercadoPago HMAC webhook polling)', () => {
  test('confirms EFECTIVO order as PEDIDOS operator and transitions MercadoPago order via real signed webhook + UI polling', async ({
    page,
    request,
  }) => {
    const seed = await resetE2EState(request)
    const clientToken = await apiLogin(request, seed.users.client.email, seed.users.client.password)
    const adminToken = await apiLogin(request, seed.users.admin.email, seed.users.admin.password)
    const address = await createAddressViaApi(request, clientToken)

    // Part A: EFECTIVO order confirmed by PEDIDOS operator decrements real stock (10 -> 8).
    const efectivoOrder = await createOrderViaApi(request, clientToken, {
      direccionId: address.id,
      formaPagoCodigo: 'EFECTIVO',
      productoId: seed.productos.burger_clasica.id,
      cantidad: 2,
    })

    await loginViaUi(page, seed.users.pedidos.email, seed.users.pedidos.password)
    await page.goto('/gestion/pedidos')
    await page.getByRole('button', { name: `Ver detalle del pedido #${efectivoOrder.id}` }).click()
    await page.getByRole('button', { name: 'Confirmar pedido' }).click()
    await page.getByRole('button', { name: 'Confirmar', exact: true }).click()

    await expect
      .poll(() => getManagementProductStock(request, adminToken, seed.productos.burger_clasica.id))
      .toBe(8)

    // Switch browser session to the client for Part B.
    await page.getByRole('button', { name: 'Cerrar sesión' }).click()
    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByRole('link', { name: 'Mi Perfil' })).toBeHidden()

    // Part B: MERCADOPAGO order -> pending attempt -> polling -> HMAC webhook -> approved (8 -> 7).
    const mpOrder = await createOrderViaApi(request, clientToken, {
      direccionId: address.id,
      formaPagoCodigo: 'MERCADOPAGO',
      productoId: seed.productos.burger_clasica.id,
      cantidad: 1,
    })

    const crearPagoResp = await request.post(`${API_BASE}/pagos/crear`, {
      headers: { Authorization: `Bearer ${clientToken}` },
      data: {
        pedido_id: mpOrder.id,
        card_token: 'tok-e2e-card',
        payment_method_id: 'visa',
        payment_type_id: 'credit_card',
        installments: 1,
      },
    })
    expect(crearPagoResp.status()).toBe(201)
    const pagoCreated = (await crearPagoResp.json()) as {
      mp_payment_id: string
      mp_status: string
    }
    expect(pagoCreated.mp_status).toBe('pending')

    await loginViaUi(page, seed.users.client.email, seed.users.client.password)
    await page.goto(`/pagar/${mpOrder.id}/resultado`)
    await expect(
      page.getByRole('heading', { name: 'Pago pendiente de confirmación' }),
    ).toBeVisible()

    // Mark the order approved in the E2E double and send a real HMAC-signed webhook.
    const approveResp = await request.post(
      `${API_ORIGIN}/__e2e__/mp/orders/${pagoCreated.mp_payment_id}/approve`,
    )
    expect(approveResp.ok()).toBe(true)

    const ts = Math.floor(Date.now() / 1000)
    const requestId = `e2e-req-${Date.now()}`
    const signature = signMercadoPagoWebhook(pagoCreated.mp_payment_id, requestId, ts)
    const webhookResp = await request.post(
      `${API_BASE}/pagos/webhook?data.id=${encodeURIComponent(pagoCreated.mp_payment_id)}`,
      {
        headers: {
          'x-request-id': requestId,
          'x-signature': signature,
        },
        data: {
          type: 'order',
          data: { id: pagoCreated.mp_payment_id },
        },
      },
    )
    expect(webhookResp.ok()).toBe(true)

    // Without reloading, UI polling picks up the approved payment and confirmed order.
    await expect(page.getByRole('heading', { name: 'Pago aprobado' })).toBeVisible({
      timeout: 15_000,
    })
    await expect(page.getByText('Confirmado')).toBeVisible({ timeout: 15_000 })

    await expect
      .poll(() => getManagementProductStock(request, adminToken, seed.productos.burger_clasica.id))
      .toBe(7)
  })
})
