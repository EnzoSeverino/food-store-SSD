import { isApiError } from '@/shared/api'
import { normalizeFieldName } from '@/shared/lib'

export interface ProductErrorView {
  form: string | null
  field: string | null
}

export const UNEXPECTED_PRODUCT_MESSAGE = 'No pudimos completar la operación. Intentá de nuevo.'

export function mapProductError(error: unknown): ProductErrorView {
  if (!error) return { form: null, field: null }
  if (!isApiError(error)) return { form: UNEXPECTED_PRODUCT_MESSAGE, field: null }

  const knownField = error.errors.find((entry) => {
    const field = normalizeFieldName(entry.field)
    return [
      'nombre',
      'descripcion',
      'imagen_url',
      'precio_base',
      'stock_cantidad',
      'cantidad',
      'categoria',
      'categorias',
      'ingredientes',
      'precio_min',
      'precio_max',
      'excluir_alergenos',
    ].includes(field)
  })
  if (knownField) {
    return { form: null, field: `${normalizeFieldName(knownField.field)}: ${knownField.message}` }
  }

  if (error.status === 409) {
    return { form: error.detail ?? 'La operación de stock no se pudo aplicar.', field: null }
  }

  return { form: error.detail ?? error.title ?? UNEXPECTED_PRODUCT_MESSAGE, field: null }
}
