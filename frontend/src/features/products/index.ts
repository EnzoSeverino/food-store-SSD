export {
  PRODUCTS_QUERY_KEY,
  productsListQuery,
  productDetailQuery,
  managementProductsListQuery,
  managementProductDetailQuery,
  useProducts,
  useManagementProducts,
  useProduct,
  useManagementProduct,
  useCreateProduct,
  useUpdateProduct,
  useDeleteProduct,
  useReplaceProductCategories,
  useReplaceProductIngredients,
  useUpdateProductAvailability,
  useUpdateProductStock,
} from './model/use-products'
export type { ProductsQueryOptions } from './model/use-products'
export { mapProductError, UNEXPECTED_PRODUCT_MESSAGE } from './model/errors'
export type { ProductErrorView } from './model/errors'
export type {
  PublicProductSummary,
  PublicProductDetail,
  ManagementProductSummary,
  ManagementProductDetail,
  ProductListResponse,
  ProductListParams,
  ProductCreatePayload,
  ProductUpdatePayload,
  ProductCategoryLinkPayload,
  ProductIngredientLinkPayload,
  ProductStockPayload,
} from './model/types'
