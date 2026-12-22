import { describe, expect, it } from 'vitest'

import { mockApi } from '../test/utils'
import { api, ApiError, jobsSearchParams, tokenStore } from './client'

describe('api client', () => {
  it('sends the token as a bearer header', async () => {
    const calls = mockApi({ 'GET /auth/me': () => ({ id: 1 }) })
    tokenStore.set('abc')
    await api.me()
    expect(calls[0].headers.get('Authorization')).toBe('Bearer abc')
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

  it('logs out when the token is rejected', async () => {
    mockApi({ 'GET /applications': () => [401, { detail: 'Invalid or expired token' }] })
    tokenStore.set('expired')
    const err = await api.listApplications().catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).status).toBe(401)
    expect(tokenStore.get()).toBeNull()
  })

  it('builds job search params, repeating country', () => {
    expect(jobsSearchParams({ q: '  backend ', country: ['US', 'CA'], has_salary: true, page: 2 }).toString()).toBe(
      'q=backend&country=US&country=CA&has_salary=true&page=2',
    )
  })
})
