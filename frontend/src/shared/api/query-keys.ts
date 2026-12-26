import type {
  MetricProductosTopParams,
  MetricRangeParams,
  MetricVentasParams,
} from './metricas'
import type { PedidoListParams } from './pedidos'
import type { ProductListParams } from './productos'
import type { AdminUserListParams } from './usuarios-admin'

export const queryKeys = {
  productos: {
    all: ['productos'] as const,
    public: {
      all: ['productos', 'public'] as const,
      list: (params: ProductListParams = {}) =>
        ['productos', 'public', 'list', params] as const,
      detail: (id: number) => ['productos', 'public', 'detail', id] as const,
    },
    management: {
      all: ['productos', 'management'] as const,
      list: (params: ProductListParams = {}) =>
        ['productos', 'management', 'list', params] as const,
      detail: (id: number, incluirEliminados = false) =>
        ['productos', 'management', 'detail', id, { incluirEliminados }] as const,
    },
  },
  catalogo: {
    alergenos: ['catalogo', 'alergenos'] as const,
  },
  categorias: {
    all: ['categorias'] as const,
  },
  ingredientes: {
    all: ['ingredientes'] as const,
    list: (params: Record<string, unknown>) => ['ingredientes', params] as const,
  },
  pedidos: {
    all: ['pedidos'] as const,
    list: (params: PedidoListParams = {}) => ['pedidos', 'list', params] as const,
    detail: (id: number) => ['pedidos', 'detail', id] as const,
    history: (id: number | null) => ['pedidos', id, 'historial'] as const,
  },
  pagos: {
    all: ['pagos'] as const,
    byPedido: (pedidoId: number) => ['pagos', pedidoId] as const,
  },
  direcciones: {
    me: ['direcciones', 'me'] as const,
  },
  profile: {
    me: ['users', 'me'] as const,
  },
  configuracion: {
    publica: ['configuracion', 'publica'] as const,
  },
  admin: {
    usuarios: {
      all: ['admin', 'usuarios'] as const,
      list: (params: AdminUserListParams = {}) =>
        ['admin', 'usuarios', 'list', params] as const,
    },
    metricas: {
      all: ['admin', 'metricas'] as const,
      resumen: (params: MetricRangeParams = {}) =>
        ['admin', 'metricas', 'resumen', params] as const,
      ventas: (params: MetricVentasParams = {}) =>
        ['admin', 'metricas', 'ventas', params] as const,
      productosTop: (params: MetricProductosTopParams = {}) =>
        ['admin', 'metricas', 'productos-top', params] as const,
      pedidosPorEstado: (params: MetricRangeParams = {}) =>
        ['admin', 'metricas', 'pedidos-por-estado', params] as const,
    },
    configuracion: ['admin', 'configuracion'] as const,
  },
} as const
