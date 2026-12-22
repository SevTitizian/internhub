import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { application, job, logIn, ME, mockApi, renderApp } from '../test/utils'

function page(items = [job({ company: 'Shopify', title: 'Backend Intern', salary: '$45/hr' })], total = items.length) {
  return { items, total, page: 1, page_size: 25 }
}

describe('JobsPage', () => {
  it('lists jobs and asks logged-out users to log in to track', async () => {
    mockApi({ 'GET /jobs': () => page() })
    renderApp('/')
    const row = (await screen.findByRole('link', { name: 'Backend Intern' })).closest('tr')!
    expect(within(row).getByText('Shopify')).toBeInTheDocument()
    expect(within(row).getByText('$45/hr')).toBeInTheDocument()
    expect(within(row).getByRole('link', { name: 'Log in to track' })).toBeInTheDocument()
  })

  it('sends search and filters to the API', async () => {
    const calls = mockApi({ 'GET /jobs': () => page() })
    const { user } = renderApp('/')
    await screen.findByText('Backend Intern')

    await user.type(screen.getByLabelText('Search jobs'), 'backend')
    await user.click(screen.getByRole('button', { name: 'Canada' }))
    await user.click(screen.getByLabelText('Salary listed'))

    await waitFor(() => {
      const last = calls.at(-1)!.params
      expect(last.get('q')).toBe('backend')
      expect(last.getAll('country')).toEqual(['CA'])
      expect(last.get('has_salary')).toBe('true')
    })
  })

  it('pages through results', async () => {
    const calls = mockApi({ 'GET /jobs': () => page(undefined, 60) })
    const { user } = renderApp('/')
    expect(await screen.findByText(/page 1 of 3/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(calls.at(-1)!.params.get('page')).toBe('2'))
  })

  it('tracks a job and shows its status afterwards', async () => {
    logIn()
    const target = job({ company: 'Stripe', title: 'API Intern' })
    let tracked: ReturnType<typeof application>[] = []
    const calls = mockApi({
      'GET /auth/me': () => ME,
      'GET /jobs': () => page([target]),
      'GET /applications': () => tracked,
      'POST /applications': ({ body }) => {
        tracked = [application({ job_id: (body as { job_id: number }).job_id, company: 'Stripe', title: 'API Intern' })]
        return [201, tracked[0]]
      },
    })
    const { user } = renderApp('/')
    await user.click(await screen.findByRole('button', { name: 'Track API Intern at Stripe' }))
    expect(await screen.findByRole('link', { name: 'Saved' })).toBeInTheDocument()
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({ job_id: target.id })
  })

  it('shows an error when the API is down', async () => {
    mockApi({ 'GET /jobs': () => [503, { detail: 'Service unavailable' }] })
    renderApp('/')
    expect(await screen.findByText(/Couldn’t load jobs: Service unavailable/)).toBeInTheDocument()
  })
})
