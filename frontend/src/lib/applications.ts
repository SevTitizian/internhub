import { useMutation, useQueryClient } from '@tanstack/react-query'

import { api } from '../api/client'
import type { Application, ApplicationUpdate, Status } from '../api/types'
import { localToday } from './format'

const KEY = ['applications']
const PAST_APPLYING: Status[] = ['applied', 'oa', 'interview', 'offer', 'rejected']

/** Changes for moving to a new status. Sends the user's local date as the applied date, since the
 * server would otherwise use the UTC date, which is tomorrow during a North American evening. */
export function statusChange(app: Application, status: Status): ApplicationUpdate {
  return !app.applied_on && PAST_APPLYING.includes(status) ? { status, applied_on: localToday() } : { status }
}

/** PATCH with an optimistic update: the board moves at once and rolls back if the server refuses. */
export function useUpdateApplication() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, changes }: { id: number; changes: ApplicationUpdate }) => api.updateApplication(id, changes),
    onMutate: async ({ id, changes }) => {
      await queryClient.cancelQueries({ queryKey: KEY })
      const previous = queryClient.getQueryData<Application[]>(KEY)
      queryClient.setQueryData<Application[]>(KEY, (apps) => apps?.map((a) => (a.id === id ? { ...a, ...changes } : a)))
      return { previous }
    },
    onError: (_err, _vars, context) => queryClient.setQueryData(KEY, context?.previous),
    onSuccess: (updated) => {
      queryClient.setQueryData<Application[]>(KEY, (apps) => apps?.map((a) => (a.id === updated.id ? updated : a)))
      queryClient.invalidateQueries({ queryKey: ['stats'] })
    },
  })
}

export function useCreateApplication() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: api.createApplication,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: KEY })
      queryClient.invalidateQueries({ queryKey: ['stats'] })
    },
  })
}

export function useDeleteApplication() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: api.deleteApplication,
    onSuccess: (_data, id) => {
      queryClient.setQueryData<Application[]>(KEY, (apps) => apps?.filter((a) => a.id !== id))
      queryClient.invalidateQueries({ queryKey: ['stats'] })
    },
  })
}
