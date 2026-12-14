import 'axios'

/**
 * Request options added by the Food Store client. Augmenting Axios here keeps
 * `api.post(url, body, { skipAuthRefresh: true })` type-safe.
 */
declare module 'axios' {
  interface AxiosRequestConfig {
    skipAuthRefresh?: boolean
    _retry?: boolean
  }
}
