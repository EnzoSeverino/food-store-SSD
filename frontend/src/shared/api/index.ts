export {
  api,
  createApiClient,
  setErrorHandler,
  setUnauthorizedHandler,
  API_TIMEOUT_MS,
} from './client'
export type {
  CreateApiClientOptions,
  ErrorHandler,
  RequestOptions,
  RetryUnauthorizedHandler,
  RetryableConfig,
  UnauthorizedHandler,
} from './client'
export { login, loginWithGoogle, register, refresh, logout, me } from './auth'
export type {
  AuthUserResponse,
  GoogleLoginPayload,
  LoginPayload,
  RegisterPayload,
  TokenResponse,
} from './auth'
export { getMyProfile, updateMyProfile, changeMyPassword } from './users'
export type {
  ChangePasswordPayload,
  ProfileUserResponse,
  UpdateProfilePayload,
} from './users'
export { getAdminUsers, updateAdminUser, setAdminUserStatus } from './usuarios-admin'
export type {
  AdminUser,
  AdminUserListParams,
  AdminUserListResponse,
  UpdateAdminUserPayload,
} from './usuarios-admin'
export { getConfiguracion, getPublicConfiguracion, updateConfiguracion } from './configuracion'
export type {
  ActualizarConfiguracionItemPayload,
  ActualizarConfiguracionPayload,
  ConfiguracionItem,
  ConfiguracionResponse,
  ConfiguracionTipo,
  PublicConfiguracion,
} from './configuracion'
export {
  getMyAddresses,
  createAddress,
  updateAddress,
  deleteAddress,
  setPrincipalAddress,
} from './addresses'
export type { Address, AddressPayload } from './addresses'
export { getCategories, createCategory, updateCategory, deleteCategory } from './categorias'
export type { CategoryTreeNode, CategoryResponse, CategoryPayload } from './categorias'
export {
  getIngredients,
  createIngredient,
  updateIngredient,
  deleteIngredient,
} from './ingredientes'
export type { Ingredient, IngredientListResponse, IngredientPayload } from './ingredientes'
export {
  getProducts,
  getProduct,
  getManagementProducts,
  getManagementProduct,
  getCatalogAllergens,
  createProduct,
  updateProduct,
  deleteProduct,
  replaceProductCategories,
  replaceProductIngredients,
  updateProductAvailability,
  updateProductStock,
} from './productos'
export type {
  ProductCategoryLinkPayload,
  ProductIngredientLinkPayload,
  CatalogAllergen,
  ProductCategory,
  ProductIngredient,
  PublicProductSummary,
  PublicProductDetail,
  ManagementProductSummary,
  ManagementProductDetail,
  ProductListResponse,
  PublicProductListResponse,
  ManagementProductListResponse,
  ProductListParams,
  ProductCreatePayload,
  ProductUpdatePayload,
  ProductCategoriesReplacePayload,
  ProductIngredientsReplacePayload,
  ProductAvailabilityPayload,
  StockOperacion,
  ProductStockPayload,
} from './productos'
export {
  crearPedido,
  validarPedido,
  obtenerHistorial,
  avanzarEstado,
  getPedidos,
  getPedido,
} from './pedidos'
export type {
  AvanzarEstadoPayload,
  CambioPrecio,
  CrearPedidoPayload,
  DireccionSnapshot,
  EstadoPedidoCodigo,
  ExclusionIngrediente,
  HistorialEstadoPedido,
  PedidoCliente,
  PedidoCreateResponse,
  PedidoDetailResponse,
  PedidoEstadoResponse,
  PedidoItemDetail,
  PedidoItemPayload,
  PedidoItemResponse,
  PedidoListItem,
  PedidoListParams,
  PedidoListResponse,
  ProblemaValidacion,
  ValidacionPedidoResponse,
  ValidarItemPayload,
  ValidarPedidoPayload,
} from './pedidos'
export {
  getMetricasResumen,
  getMetricasVentas,
  getMetricasProductosTop,
  getMetricasPedidosPorEstado,
} from './metricas'
export type {
  MetricGranularidad,
  MetricRangeParams,
  MetricVentasParams,
  MetricProductosTopParams,
  MetricProductoTop,
  MetricEstadoItem,
  MetricResumen,
  MetricVentaPunto,
  MetricVentasResponse,
  MetricProductosTopResponse,
  MetricPedidosPorEstadoResponse,
} from './metricas'
export {
  ApiError,
  isApiError,
  isCanceledError,
  toApiError,
  CANCELED_ERROR_TYPE,
  NETWORK_ERROR_TYPE,
  NETWORK_ERROR_TITLE,
  UNEXPECTED_ERROR_TYPE,
} from './problems'
export type { FieldError, ProblemDetails } from './problems'
export { crearPago, crearPreferenciaPago, getPago, sincronizarPago } from './pagos'
export type {
  CrearPagoPayload,
  PagoResponse,
  PagoStatus,
  PaymentTypeId,
  PreferenciaPagoResponse,
} from './pagos'
export { queryKeys } from './query-keys'
export { ERROR_MESSAGES, errorMessageFor } from './error-messages'
export type { ErrorMessage } from './error-messages'
export { shouldToast, toastError } from './error-toast'
