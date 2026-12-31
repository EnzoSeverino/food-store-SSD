import { errorMessageFor, isApiError } from '@/shared/api'
import { normalizeFieldName, UNEXPECTED_OPERATION_MESSAGE } from '@/shared/lib'

export interface CategoryErrorView {
  form: string | null
  field: string | null
  parentField: string | null
}

export const UNEXPECTED_CATEGORY_MESSAGE = UNEXPECTED_OPERATION_MESSAGE

const CATEGORY_ERROR_BY_TYPE: Record<string, CategoryErrorView> = {
  'urn:foodstore:error:duplicate-category': {
    form: null,
    field: 'Ya existe una categoría con ese nombre en el mismo nivel.',
    parentField: null,
  },
  'urn:foodstore:error:category-name-required': {
    form: null,
    field: 'El nombre de la categoría es obligatorio.',
    parentField: null,
  },
  'urn:foodstore:error:category-name-too-long': {
    form: null,
    field: 'El nombre de la categoría no puede superar los 100 caracteres.',
    parentField: null,
  },
  'urn:foodstore:error:category-self-parent': {
    form: null,
    field: null,
    parentField: 'Una categoría no puede ser su propia categoría padre.',
  },
  'urn:foodstore:error:category-cycle': {
    form: null,
    field: null,
    parentField: 'No podés mover una categoría dentro de una de sus propias subcategorías.',
  },
  'urn:foodstore:error:parent-category-not-found': {
    form: null,
    field: null,
    parentField: 'La categoría padre seleccionada no existe o fue eliminada.',
  },
  'urn:foodstore:error:category-has-children': {
    form: 'No se puede eliminar la categoría porque tiene subcategorías activas. Reasignalas o eliminalas primero.',
    field: null,
    parentField: null,
  },
  'urn:foodstore:error:category-has-products': {
    form: 'No se puede eliminar la categoría porque tiene productos activos asociados. Reasignalos primero.',
    field: null,
    parentField: null,
  },
  'urn:foodstore:error:category-not-found': {
    form: 'La categoría no existe o ya fue eliminada.',
    field: null,
    parentField: null,
  },
}

const CATEGORY_ERROR_BY_DETAIL: Record<string, CategoryErrorView> = {
  'A category with this name already exists at the same level.':
    CATEGORY_ERROR_BY_TYPE['urn:foodstore:error:duplicate-category'],
  'Category has active child categories; reassign or remove them first.':
    CATEGORY_ERROR_BY_TYPE['urn:foodstore:error:category-has-children'],
  'Category has active associated products; reassign them first.':
    CATEGORY_ERROR_BY_TYPE['urn:foodstore:error:category-has-products'],
  'A category cannot be its own parent.':
    CATEGORY_ERROR_BY_TYPE['urn:foodstore:error:category-self-parent'],
  'A category cannot be moved under one of its own descendants.':
    CATEGORY_ERROR_BY_TYPE['urn:foodstore:error:category-cycle'],
}

export function mapCategoryError(error: unknown): CategoryErrorView {
  if (!error) return { form: null, field: null, parentField: null }
  if (!isApiError(error))
    return { form: UNEXPECTED_CATEGORY_MESSAGE, field: null, parentField: null }

  const byType = CATEGORY_ERROR_BY_TYPE[error.type]
  if (byType) return byType

  if (error.detail) {
    const byDetail = CATEGORY_ERROR_BY_DETAIL[error.detail]
    if (byDetail) return byDetail
  }

  const nombreError = error.errors.find((e) => normalizeFieldName(e.field) === 'nombre')
  const padreError = error.errors.find((e) => normalizeFieldName(e.field) === 'padre_id')
  if (nombreError || padreError) {
    return {
      form: null,
      field: nombreError?.message ?? null,
      parentField: padreError?.message ?? null,
    }
  }

  if (error.status === 409) {
    return {
      form: error.detail ?? 'La categoría no se puede eliminar en este estado.',
      field: null,
      parentField: null,
    }
  }

  if (error.status === 403 || error.status === 404 || error.status >= 500 || error.status === 0) {
    return { form: errorMessageFor(error).message, field: null, parentField: null }
  }

  return {
    form: error.detail ?? error.title ?? UNEXPECTED_CATEGORY_MESSAGE,
    field: null,
    parentField: null,
  }
}
