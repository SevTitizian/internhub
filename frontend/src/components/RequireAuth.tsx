import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'

import { useAuth } from '../auth/useAuth'

export default function RequireAuth({ children }: { children: ReactNode }) {
  const { isLoggedIn, isLoading } = useAuth()
  const location = useLocation()
  if (isLoading) return <p className="text-sm text-slate-500">Loading…</p> // still asking the server
  if (!isLoggedIn) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />
  return children
}
