import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  createAddress,
  deleteAddress,
  getMyAddresses,
  queryKeys,
  setPrincipalAddress,
  updateAddress,
  type AddressPayload,
} from '@/shared/api'

export const ADDRESSES_QUERY_KEY = queryKeys.direcciones.me

export const addressesQuery = queryOptions({
  queryKey: ADDRESSES_QUERY_KEY,
  queryFn: ({ signal }) => getMyAddresses({ signal }),
  staleTime: 60_000,
})

export function useAddresses() {
  return useQuery(addressesQuery)
}

export function useCreateAddress() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: AddressPayload) => createAddress(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ADDRESSES_QUERY_KEY })
    },
  })
}

export function useUpdateAddress() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: AddressPayload }) =>
      updateAddress(id, payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ADDRESSES_QUERY_KEY })
    },
  })
}

export function useDeleteAddress() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => deleteAddress(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ADDRESSES_QUERY_KEY })
    },
  })
}

export function useSetPrincipalAddress() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => setPrincipalAddress(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ADDRESSES_QUERY_KEY })
    },
  })
}
