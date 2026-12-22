import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, type ReactNode } from 'react'

import { api, onUnauthorized } from '../api/client'
import type { User } from '../api/types'
import { AuthContext, type AuthState } from './context'

const ME = ['me']
const PRIVATE = [['applications'], ['stats']]

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  // The session cookie is httpOnly, so asking the server is the only way to know who is logged in.
  const me = useQuery({ queryKey: ME, queryFn: api.me, retry: false, staleTime: Infinity })

  const signedOut = useCallback(() => {
    queryClient.setQueryData<User | null>(ME, null)
    PRIVATE.forEach((queryKey) => queryClient.removeQueries({ queryKey }))
  }, [queryClient])
  useEffect(() => onUnauthorized(signedOut), [signedOut])

  // A check still running from page load started before the session cookie existed and would answer
  // "logged out", and fetchQuery would reuse it: cancel it so this fetch asks again.
  const signedIn = useCallback(async () => {
    await queryClient.cancelQueries({ queryKey: ME })
    return queryClient.fetchQuery({ queryKey: ME, queryFn: api.me, staleTime: 0 })
  }, [queryClient])

  const login = useCallback(
    async (email: string, password: string) => {
      await api.login(email, password)
      await signedIn()
    },
    [signedIn],
  )
  const register = useCallback(
    async (email: string, password: string) => {
      await api.register(email, password)
      await signedIn()
    },
    [signedIn],
  )
  const resetPassword = useCallback(
    async (token: string, password: string) => {
      await api.resetPassword(token, password)
      await signedIn()
    },
    [signedIn],
  )
  const logout = useCallback(async () => {
    await api.logout().catch(() => undefined) // signed out locally either way
    signedOut()
  }, [signedOut])
  const deleteAccount = useCallback(
    async (password: string) => {
      await api.deleteAccount(password)
      signedOut()
    },
    [signedOut],
  )

  const value = useMemo<AuthState>(
    () => ({
      user: me.data ?? null,
      isLoggedIn: !!me.data,
      isLoading: me.isPending,
      login,
      register,
      resetPassword,
      logout,
      deleteAccount,
    }),
    [me.data, me.isPending, login, register, resetPassword, logout, deleteAccount],
  )
  return <AuthContext value={value}>{children}</AuthContext>
}
