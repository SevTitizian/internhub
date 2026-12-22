import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo, useSyncExternalStore, type ReactNode } from 'react'

import { api, tokenStore } from '../api/client'
import { AuthContext, type AuthState } from './context'

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const token = useSyncExternalStore(tokenStore.subscribe, tokenStore.get)
  const me = useQuery({ queryKey: ['me', token], queryFn: api.me, enabled: !!token, retry: false })

  const login = useCallback(async (email: string, password: string) => {
    tokenStore.set((await api.login(email, password)).access_token)
  }, [])
  const register = useCallback(async (email: string, password: string) => {
    tokenStore.set((await api.register(email, password)).access_token)
  }, [])
  const logout = useCallback(() => {
    tokenStore.clear()
    queryClient.removeQueries({ queryKey: ['applications'] })
  }, [queryClient])

  const value = useMemo<AuthState>(
    () => ({
      user: me.data ?? null,
      isLoggedIn: !!token,
      isLoading: !!token && me.isPending,
      login,
      register,
      logout,
    }),
    [token, me.data, me.isPending, login, register, logout],
  )
  return <AuthContext value={value}>{children}</AuthContext>
}
