import { describe, expect, it, vi } from 'vitest'

import { mockApi } from '../test/utils'
import { api, jobsSearchParams, onUnauthorized } from './client'

describe('api client', () => {
  it('marks every request so the server accepts cookie-authenticated changes', async () => {
    const calls = mockApi({ 'POST /applications': () => [201, {}] })
    await api.createApplication({ company: 'A', title: 'B' })
    expect(calls[0].headers.get('X-Requested-With')).toBe('InternHub')
    expect(calls[0].headers.get('Authorization')).toBeNull() // the session is the httpOnly cookie
  })

  it('sends login as an OAuth2 form', async () => {
    const calls = mockApi({ 'POST /auth/login': () => ({ access_token: 't', token_type: 'bearer' }) })
    await api.login('ada@example.com', 'pw')
    expect(calls[0].body).toEqual({ username: 'ada@example.com', password: 'pw' })
  })

  it('turns FastAPI validation errors into readable messages', async () => {
    mockApi({
      'POST /applications': () => [422, { detail: [{ loc: ['body', 'company'], msg: 'Value error, give job_id, or company and title' }] }],
    })
    await expect(api.createApplication({})).rejects.toThrow('company: give job_id, or company and title')
  })

  it('reports a lost session, but not a failed login', async () => {
    const listener = vi.fn()
    const stop = onUnauthorized(listener)
    mockApi({
      'GET /applications': () => [401, { detail: 'Not logged in' }],
      'POST /auth/login': () => [401, { detail: 'Wrong email or password' }],
    })
    await expect(api.listApplications()).rejects.toThrow('Not logged in')
    await expect(api.login('a@b.c', 'x')).rejects.toThrow('Wrong email or password')
    expect(listener).toHaveBeenCalledTimes(1)
    stop()
  })

  it('treats a 401 from /auth/me as logged out', async () => {
    mockApi({})
    expect(await api.me()).toBeNull()
  })

  it('builds job search params, repeating country', () => {
    expect(jobsSearchParams({ q: '  backend ', country: ['US', 'CA'], has_salary: true, page: 2 }).toString()).toBe(
      'q=backend&country=US&country=CA&has_salary=true&page=2',
    )
  })
})
