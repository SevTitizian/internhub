import { useQuery } from '@tanstack/react-query'

import { api } from '../api/client'

/** Account features this deployment supports. They only change on a redeploy, so fetch once. */
export function useAuthOptions() {
  return useQuery({ queryKey: ['auth-options'], queryFn: api.authOptions, staleTime: Infinity })
}
