import { describe, expect, it, vi } from 'vitest'

import { api } from './client'
import {
  createProduct,
  deleteProduct,
  getCatalogAllergens,
  getManagementProduct,
  getManagementProducts,
  getProduct,
  getProducts,
  replaceProductCategories,
  replaceProductIngredients,
  updateProductAvailability,
  updateProductStock,
  updateProduct,
} from './productos'

vi.mock('./client', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}))

const mockedApi = vi.mocked(api, true)

describe('productos api', () => {
  it('lists products with filters', async () => {
    mockedApi.get.mockResolvedValueOnce({
      data: { items: [], total: 0, skip: 0, limit: 20 },
    } as never)

    const result = await getProducts({ skip: 0, limit: 20, categoria: 3, busqueda: 'pizza' })

    expect(mockedApi.get).toHaveBeenCalledWith('/productos', {
      params: { skip: 0, limit: 20, categoria: 3, busqueda: 'pizza' },
    })
    expect(result.total).toBe(0)
  })

  it('gets product detail with include deleted flag', async () => {
    mockedApi.get.mockResolvedValueOnce({ data: { id: 1, nombre: 'Pizza' } } as never)

    const result = await getProduct(1, { incluir_eliminados: true })

    expect(mockedApi.get).toHaveBeenCalledWith('/productos/1', {
      params: { incluir_eliminados: true },
    })
    expect(result.id).toBe(1)
  })

  it('gets public catalog allergen options from /productos/alergenos', async () => {
    mockedApi.get.mockResolvedValueOnce({ data: [{ id: 7, nombre: 'Maní' }] } as never)

    const result = await getCatalogAllergens()

    expect(mockedApi.get).toHaveBeenCalledWith('/productos/alergenos')
    expect(result).toEqual([{ id: 7, nombre: 'Maní' }])
  })

  it('creates, updates and deletes product', async () => {
    mockedApi.post.mockResolvedValueOnce({ data: { id: 10 } } as never)
    mockedApi.put.mockResolvedValueOnce({ data: { id: 10, nombre: 'Nuevo' } } as never)
    mockedApi.delete.mockResolvedValueOnce({} as never)

    await createProduct({
      nombre: 'Pizza',
      descripcion: 'Desc',
      imagen_url: 'https://img.test/pizza.png',
      precio_base: 100,
      stock_cantidad: 2,
    })
    await updateProduct(10, {
      nombre: 'Nuevo',
      descripcion: 'Desc',
      imagen_url: 'https://img.test/pizza.png',
      precio_base: 120,
    })
    await deleteProduct(10)

    expect(mockedApi.post).toHaveBeenCalledWith(
      '/productos',
      expect.objectContaining({ nombre: 'Pizza' }),
    )
    expect(mockedApi.put).toHaveBeenCalledWith(
      '/productos/10',
      expect.objectContaining({ nombre: 'Nuevo' }),
    )
    expect(mockedApi.delete).toHaveBeenCalledWith('/productos/10')
  })

  it('replaces associations and updates availability/stock', async () => {
    mockedApi.put.mockResolvedValue({ data: { id: 1 } } as never)
    mockedApi.patch.mockResolvedValue({ data: { id: 1 } } as never)

    await replaceProductCategories(1, { categorias: [{ categoria_id: 2, es_principal: true }] })
    await replaceProductIngredients(1, {
      ingredientes: [{ ingrediente_id: 3, es_removible: false }],
    })
    await updateProductAvailability(1, { disponible: false })
    await updateProductStock(1, { cantidad: -1, operacion: 'incremento' })

    expect(mockedApi.put).toHaveBeenCalledWith('/productos/1/categorias', {
      categorias: [{ categoria_id: 2, es_principal: true }],
    })
    expect(mockedApi.put).toHaveBeenCalledWith('/productos/1/ingredientes', {
      ingredientes: [{ ingrediente_id: 3, es_removible: false }],
    })
    expect(mockedApi.patch).toHaveBeenCalledWith('/productos/1/disponibilidad', {
      disponible: false,
    })
    expect(mockedApi.patch).toHaveBeenCalledWith('/productos/1/stock', {
      cantidad: -1,
      operacion: 'incremento',
    })
  })

  it('lists and gets products from dedicated management endpoints', async () => {
    mockedApi.get
      .mockResolvedValueOnce({ data: { items: [], total: 0, skip: 0, limit: 10 } } as never)
      .mockResolvedValueOnce({ data: { id: 5, nombre: 'Burger', stock_cantidad: 3 } } as never)

    await getManagementProducts({ skip: 0, limit: 10, incluir_eliminados: true })
    const detail = await getManagementProduct(5, { incluir_eliminados: true })

    expect(mockedApi.get).toHaveBeenNthCalledWith(1, '/gestion/productos', {
      params: { skip: 0, limit: 10, incluir_eliminados: true },
    })
    expect(mockedApi.get).toHaveBeenNthCalledWith(2, '/gestion/productos/5', {
      params: { incluir_eliminados: true },
    })
    expect(detail.stock_cantidad).toBe(3)
  })

  it('forwards AbortSignal to GET product endpoints when provided', async () => {
    const controller = new AbortController()
    mockedApi.get
      .mockResolvedValueOnce({ data: { items: [], total: 0, skip: 0, limit: 12 } } as never)
      .mockResolvedValueOnce({ data: [] } as never)

    await getProducts({ skip: 0, limit: 12 }, { signal: controller.signal })
    await getCatalogAllergens({ signal: controller.signal })

    expect(mockedApi.get).toHaveBeenNthCalledWith(1, '/productos', {
      params: { skip: 0, limit: 12 },
      signal: controller.signal,
    })
    expect(mockedApi.get).toHaveBeenNthCalledWith(2, '/productos/alergenos', {
      signal: controller.signal,
    })
  })
})
