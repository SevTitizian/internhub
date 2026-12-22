import type {
  Application,
  ApplicationCreate,
  ApplicationUpdate,
  JobPage,
  JobQuery,
  Stats,
  Status,
  Token,
  User,
} from './types'

// ---------- token storage ----------

const TOKEN_KEY = 'internhub.token'
const listeners = new Set<() => void>()

export const tokenStore = {
  get: (): string | null => localStorage.getItem(TOKEN_KEY),
  set(token: string) {
    localStorage.setItem(TOKEN_KEY, token)
    listeners.forEach((l) => l())
  },
  clear() {
    localStorage.removeItem(TOKEN_KEY)
    listeners.forEach((l) => l())
  },
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
}

// ---------- requests ----------

export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

type FastApiDetail = string | { msg: string; loc?: (string | number)[] }[]

async function errorMessage(res: Response): Promise<string> {
  try {
    const { detail } = (await res.json()) as { detail?: FastApiDetail }
    if (typeof detail === 'string') return detail
    if (Array.isArray(detail)) {
      return detail
        .map((d) => {
          const field = d.loc?.filter((p) => p !== 'body').join('.')
          const msg = d.msg.replace(/^Value error, /, '')
          return field ? `${field}: ${msg}` : msg
        })
        .join('; ')
    }
  } catch {
    // not JSON; fall through
  }
  return `Request failed (${res.status})`
}

interface RequestOptions extends Omit<RequestInit, 'body'> {
  json?: unknown
  form?: Record<string, string>
}

export async function request<T>(path: string, { json, form, ...init }: RequestOptions = {}): Promise<T> {
  const headers = new Headers(init.headers)
  const token = tokenStore.get()
  if (token) headers.set('Authorization', `Bearer ${token}`)
  let body: BodyInit | undefined
  if (json !== undefined) {
    headers.set('Content-Type', 'application/json')
    body = JSON.stringify(json)
  } else if (form) {
    body = new URLSearchParams(form)
  }

  const res = await fetch(`/api${path}`, { ...init, headers, body })
  if (res.status === 401 && token) tokenStore.clear() // expired or revoked: log out everywhere
  if (!res.ok) throw new ApiError(res.status, await errorMessage(res))
  return (res.status === 204 ? undefined : await res.json()) as T
}

export function jobsSearchParams(query: JobQuery): URLSearchParams {
  const params = new URLSearchParams()
  if (query.q?.trim()) params.set('q', query.q.trim())
  query.country?.forEach((c) => params.append('country', c))
  if (query.has_salary) params.set('has_salary', 'true')
  if (query.sort) params.set('sort', query.sort)
  if (query.page) params.set('page', String(query.page))
  if (query.page_size) params.set('page_size', String(query.page_size))
  return params
}

// ---------- endpoints ----------

export const api = {
  listJobs: (query: JobQuery) => request<JobPage>(`/jobs?${jobsSearchParams(query)}`),

  register: (email: string, password: string) =>
    request<Token>('/auth/register', { method: 'POST', json: { email, password } }),
  login: (email: string, password: string) =>
    request<Token>('/auth/login', { method: 'POST', form: { username: email, password } }),
  me: () => request<User>('/auth/me'),

  listApplications: (status?: Status) =>
    request<Application[]>(`/applications${status ? `?status=${status}` : ''}`),
  createApplication: (body: ApplicationCreate) =>
    request<Application>('/applications', { method: 'POST', json: body }),
  updateApplication: (id: number, body: ApplicationUpdate) =>
    request<Application>(`/applications/${id}`, { method: 'PATCH', json: body }),
  deleteApplication: (id: number) => request<void>(`/applications/${id}`, { method: 'DELETE' }),

  getStats: () => request<Stats>('/stats'),
}
