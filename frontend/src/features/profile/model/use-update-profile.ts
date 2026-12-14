import { useMutation, useQueryClient } from '@tanstack/react-query'

import { updateMyProfile } from '@/shared/api'

import { PROFILE_QUERY_KEY } from './use-profile'

export function useUpdateProfile() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: updateMyProfile,
    onSuccess: (user) => {
      queryClient.setQueryData(PROFILE_QUERY_KEY, user)
    },
  })
}
