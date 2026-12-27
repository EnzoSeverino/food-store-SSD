import { createHmac } from 'node:crypto'

import { expect, type APIRequestContext, type Page } from '@playwright/test'

export const API_ORIGIN = 'http://localhost:18000'
export const API_BASE = `${API_ORIGIN}/api/v1`
export const E2E_WEBHOOK_SECRET = 'e2e-webhook-secret-v2'

export interface E2ESeedUser {
  id: number
  email: string
  password: string
}

export interface E2ESeedData {
  users: {
    admin: E2ESeedUser
    pedidos: E2ESeedUser
    client: E2ESeedUser
  }
  categorias: {
    hamburguesas: { id: number; nombre: string }
    bebidas: { id: number; nombre: string }
  }
  ingredientes: {
    cebolla: { id: number; nombre: string }
    mani: { id: number; nombre: string }
    carne: { id: number; nombre: string }
  }
  productos: {
    burger_clasica: { id: number; nombre: string; precio_base: number }
    burger_satay: { id: number; nombre: string; precio_base: number }
    limonada: { id: number; nombre: string; precio_base: number }
  }
}

export async function resetE2EState(request: APIRequestContext): Promise<E2ESeedData> {
  const response = await request.post(`${API_ORIGIN}/__e2e__/reset`)
  expect(response.ok(), `E2E reset failed with ${response.status()}`).toBe(true)
  return (await response.json()) as E2ESeedData
}

export async function apiLogin(
  request: APIRequestContext,
  email: string,
  password: string,
): Promise<string> {
  const response = await request.post(`${API_BASE}/auth/login`, {
    data: { email, password },
  })
  expect(response.ok(), `API login failed for ${email}: ${response.status()}`).toBe(true)
  const body = (await response.json()) as { access_token: string }
  return body.access_token
}

export async function loginViaUi(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/login')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Contraseña', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Iniciar sesión' }).click()
  await expect(page).not.toHaveURL(/\/login$/)
}

export async function createAddressViaApi(
  request: APIRequestContext,
  token: string,
): Promise<{ id: number }> {
  const response = await request.post(`${API_BASE}/direcciones`, {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      calle: 'Av. Corrientes',
      numero: '1234',
      piso_departamento: '4B',
      ciudad: 'CABA',
      codigo_postal: '1043',
    },
  })
  expect(response.ok(), `Create address failed: ${response.status()}`).toBe(true)
  return (await response.json()) as { id: number }
}

export async function createOrderViaApi(
  request: APIRequestContext,
  token: string,
  params: {
    direccionId: number
    formaPagoCodigo: 'EFECTIVO' | 'TRANSFERENCIA' | 'MERCADOPAGO' | 'TARJETA'
    productoId: number
    cantidad: number
    exclusiones?: number[]
  },
): Promise<{ id: number; total: number; estado_codigo: string }> {
  const response = await request.post(`${API_BASE}/pedidos`, {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      direccion_id: params.direccionId,
      forma_pago_codigo: params.formaPagoCodigo,
      items: [
        {
          producto_id: params.productoId,
          cantidad: params.cantidad,
          exclusiones: params.exclusiones ?? [],
        },
      ],
    },
  })
  expect(response.ok(), `Create order failed: ${response.status()}`).toBe(true)
  return (await response.json()) as { id: number; total: number; estado_codigo: string }
}

export async function getManagementProductStock(
  request: APIRequestContext,
  adminToken: string,
  productId: number,
): Promise<number> {
  const response = await request.get(`${API_BASE}/gestion/productos/${productId}`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  })
  expect(response.ok(), `Get management product failed: ${response.status()}`).toBe(true)
  const body = (await response.json()) as { stock_cantidad: number }
  return body.stock_cantidad
}

export function signMercadoPagoWebhook(
  dataId: string,
  requestId: string,
  timestamp: number,
  secret = E2E_WEBHOOK_SECRET,
): string {
  const manifest = `id:${dataId.toLowerCase()};request-id:${requestId};ts:${timestamp};`
  const digest = createHmac('sha256', secret).update(manifest).digest('hex')
  return `ts=${timestamp},v1=${digest}`
}
