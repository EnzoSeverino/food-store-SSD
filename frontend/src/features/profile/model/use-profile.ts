import { queryOptions, useQuery } from '@tanstack/react-query'

import { getMyProfile, queryKeys } from '@/shared/api'

export const PROFILE_QUERY_KEY = queryKeys.profile.me

export const profileQuery = queryOptions({
  queryKey: PROFILE_QUERY_KEY,
  queryFn: ({ signal }) => getMyProfile({ signal }),
  staleTime: 5 * 60 * 1000,
})

export function useProfile() {
  return useQuery(profileQuery)
}
