import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { vi } from 'vitest'

import App from '../App'
import type { Application, Job } from '../api/types'
import { AuthProvider } from '../auth/AuthContext'

export interface Call {
  method: string
  path: string
  params: URLSearchParams
  body: unknown
  headers: Headers
}

type Handler = (call: Call) => unknown | [number, unknown]

/** Fake API: keys are "METHOD /path" (path without /api and query). Returns the recorded calls. */
export function mockApi(routes: Record<string, Handler>) {
  const calls: Call[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init: RequestInit = {}) => {
      const url = new URL(input, 'http://test')
      const method = init.method ?? 'GET'
      const path = url.pathname.replace(/^\/api/, '')
      let body: unknown = init.body
      if (typeof init.body === 'string') body = JSON.parse(init.body)
      else if (init.body instanceof URLSearchParams) body = Object.fromEntries(init.body)
      const call = { method, path, params: url.searchParams, body, headers: new Headers(init.headers) }
      calls.push(call)
      const key = Object.keys(routes).find((k) => {
        const [m, p] = k.split(' ')
        return m === method && new RegExp(`^${p.replace(/:\w+/g, '[^/]+')}$`).test(path)
      })
      if (!key && method === 'GET' && path === '/auth/me') {
        return new Response(JSON.stringify({ detail: 'Not logged in' }), { status: 401 }) // logged out by default
      }
      if (!key && method === 'GET' && path === '/auth/options') {
        return new Response(JSON.stringify({ password_reset: true }), { status: 200 })
      }
      if (!key) return new Response(JSON.stringify({ detail: `no mock for ${method} ${path}` }), { status: 500 })
      const result = routes[key](call)
      const [status, data] = Array.isArray(result) && typeof result[0] === 'number' ? result : [200, result]
      return status === 204 ? new Response(null, { status }) : new Response(JSON.stringify(data), { status })
    }),
  )
  return calls
}

export function renderApp(route = '/') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const user = userEvent.setup()
  const utils = render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={[route]}>
          <App />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  )
  return { user, queryClient, ...utils }
}

export const ME = { id: 1, email: 'ada@example.com', created_at: '2026-12-01T00:00:00Z' }

let nextId = 1
export function job(overrides: Partial<Job> = {}): Job {
  const id = nextId++
  return {
    id, source: 'Greenhouse', company: 'Acme', domain: '', title: `Software Intern ${id}`, location: 'Toronto, ON',
    country: 'CA', countries: ['CA'], salary: '', description: '', url: `https://acme.com/${id}`, category: 'Software',
    bachelors: true, sponsorship: '', posted_at: '2026-12-01T00:00:00Z', is_active: true, ...overrides,
  }
}

export function application(overrides: Partial<Application> = {}): Application {
  const id = nextId++
  return {
    id, job_id: null, company: 'Acme', title: `Software Intern ${id}`, url: '', domain: '', status: 'saved', notes: '',
    applied_on: null, next_step: '', next_step_on: null, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z',
    events: [{ from_status: null, to_status: 'saved', changed_at: '2026-12-01T00:00:00Z' }], ...overrides,
  }
}
