import { useMutation } from '@tanstack/react-query'

import { changeMyPassword } from '@/shared/api'

export function useChangePassword() {
  return useMutation({
    mutationFn: changeMyPassword,
  })
}
