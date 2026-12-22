import type { ReactNode } from 'react'
import { NavLink, Outlet } from 'react-router'

import { useAuth } from '../auth/useAuth'

function NavItem({ to, children }: { to: string; children: ReactNode }) {
  return (
    <NavLink
      to={to}
      end
      className={({ isActive }) =>
        `whitespace-nowrap rounded-md px-2 py-1.5 text-sm font-medium sm:px-3 ${
          isActive ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
        }`
      }
    >
      {children}
    </NavLink>
  )
}

export default function Layout() {
  const { user, isLoggedIn, logout } = useAuth()
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-2 px-4 sm:gap-6">
          <NavLink to="/" aria-label="InternHub home" className="flex items-center gap-2 font-semibold tracking-tight">
            <img src="/favicon.svg" alt="" className="size-6" />
            <span className="hidden sm:inline">InternHub</span>
          </NavLink>
          <nav className="flex gap-0.5 sm:gap-1">
            <NavItem to="/">Jobs</NavItem>
            <NavItem to="/board">
              <span className="sm:hidden">Board</span>
              <span className="hidden sm:inline">My applications</span>
            </NavItem>
            <NavItem to="/stats">Stats</NavItem>
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm">
            {isLoggedIn ? (
              <>
                <NavLink to="/account" className="text-slate-500 hover:text-slate-900">
                  <span className="sm:hidden">Account</span>
                  <span className="hidden sm:inline">{user?.email}</span>
                </NavLink>
                <button onClick={() => void logout()} className="whitespace-nowrap rounded-md px-2 py-1.5 text-slate-600 hover:bg-slate-100 sm:px-3">
                  Log out
                </button>
              </>
            ) : (
              <NavLink to="/login" className="whitespace-nowrap rounded-md bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-500">
                Log in
              </NavLink>
            )}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  )
}
