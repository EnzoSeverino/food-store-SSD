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

test.describe('Flow 4 — Payments (EFECTIVO auto-confirm & TARJETA HMAC webhook polling)', () => {
  test('auto-confirms EFECTIVO order with stock decrement and transitions TARJETA order via real signed webhook + UI polling', async ({
    page,
    request,
  }) => {
    const seed = await resetE2EState(request)
    const clientToken = await apiLogin(request, seed.users.client.email, seed.users.client.password)
    const adminToken = await apiLogin(request, seed.users.admin.email, seed.users.admin.password)
    const address = await createAddressViaApi(request, clientToken)

    // Part A: EFECTIVO order auto-confirms on creation and decrements real stock (10 -> 8).
    const efectivoOrder = await createOrderViaApi(request, clientToken, {
      direccionId: address.id,
      formaPagoCodigo: 'EFECTIVO',
      productoId: seed.productos.burger_clasica.id,
      cantidad: 2,
    })
    expect(efectivoOrder.estado_codigo).toBe('CONFIRMADO')

    await expect
      .poll(() => getManagementProductStock(request, adminToken, seed.productos.burger_clasica.id))
      .toBe(8)

    // Part B: TARJETA order -> pending attempt -> polling -> HMAC webhook -> approved (8 -> 7).
    const cardOrder = await createOrderViaApi(request, clientToken, {
      direccionId: address.id,
      formaPagoCodigo: 'TARJETA',
      productoId: seed.productos.burger_clasica.id,
      cantidad: 1,
    })
    expect(cardOrder.estado_codigo).toBe('PENDIENTE')

    const crearPagoResp = await request.post(`${API_BASE}/pagos/crear`, {
      headers: { Authorization: `Bearer ${clientToken}` },
      data: {
        pedido_id: cardOrder.id,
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
    await page.goto(`/pagar/${cardOrder.id}/resultado`)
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
