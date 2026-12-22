import { NavLink, Outlet } from 'react-router'

import { useAuth } from '../auth/useAuth'

function NavItem({ to, children }: { to: string; children: string }) {
  return (
    <NavLink
      to={to}
      end
      className={({ isActive }) =>
        `rounded-md px-3 py-1.5 text-sm font-medium ${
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
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-6 px-4">
          <NavLink to="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <img src="/favicon.svg" alt="" className="size-6" />
            InternHub
          </NavLink>
          <nav className="flex gap-1">
            <NavItem to="/">Jobs</NavItem>
            <NavItem to="/board">My applications</NavItem>
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm">
            {isLoggedIn ? (
              <>
                <span className="hidden text-slate-500 sm:inline">{user?.email}</span>
                <button onClick={logout} className="rounded-md px-3 py-1.5 text-slate-600 hover:bg-slate-100">
                  Log out
                </button>
              </>
            ) : (
              <NavLink to="/login" className="rounded-md bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-500">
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
