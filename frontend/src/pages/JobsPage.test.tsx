import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { application, type Call, job, ME, mockApi, renderApp } from '../test/utils'

function page(items = [job({ company: 'Shopify', title: 'Backend Intern', salary: '$45/hr' })], total = items.length) {
  return { items, total, page: 1, page_size: 25 }
}

/** The filters of the most recent jobs request (other calls, like /auth/me, are skipped). */
const lastSearch = (calls: Call[]) => calls.filter((c) => c.path === '/jobs').at(-1)!.params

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

  it('ranks searches by best match and goes back to newest when the search is cleared', async () => {
    const calls = mockApi({ 'GET /jobs': () => page() })
    const { user } = renderApp('/')
    await screen.findByText('Backend Intern')
    const sort = screen.getByLabelText('Sort')
    expect(sort).toHaveValue('newest')
    expect(within(sort).queryByRole('option', { name: 'Best match' })).not.toBeInTheDocument()

    await user.type(screen.getByLabelText('Search jobs'), 'backend')
    await waitFor(() => expect(lastSearch(calls).get('sort')).toBe('relevance'))
    expect(sort).toHaveValue('relevance')

    await user.selectOptions(sort, 'company')
    await waitFor(() => expect(lastSearch(calls).get('sort')).toBe('company'))

    await user.clear(screen.getByLabelText('Search jobs'))
    await waitFor(() => expect(lastSearch(calls).get('q')).toBeNull())
    expect(screen.getByLabelText('Sort')).toHaveValue('company')
    await user.click(screen.getByRole('button', { name: 'Canada' }))
    await waitFor(() => expect(lastSearch(calls).getAll('country')).toEqual(['CA']))
    expect(lastSearch(calls).get('sort')).toBe('company')
  })

  it('drops best match when the search it ranked is cleared', async () => {
    const calls = mockApi({ 'GET /jobs': () => page() })
    const { user } = renderApp('/?q=backend')
    await screen.findByText('Backend Intern')
    expect(screen.getByLabelText('Sort')).toHaveValue('relevance')
    await user.clear(screen.getByLabelText('Search jobs'))
    await waitFor(() => expect(lastSearch(calls).get('q')).toBeNull())
    expect(screen.getByLabelText('Sort')).toHaveValue('newest')
    expect(lastSearch(calls).get('sort')).toBe('newest')
  })

  it('pages through results', async () => {
    const calls = mockApi({ 'GET /jobs': () => page(undefined, 60) })
    const { user } = renderApp('/')
    expect(await screen.findByText(/page 1 of 3/i)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(calls.at(-1)!.params.get('page')).toBe('2'))
  })

  it('tracks a job and shows its status afterwards', async () => {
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

  it('filters to one company from its name, with a way back to all', async () => {
    const calls = mockApi({ 'GET /jobs': () => page() })
    const { user } = renderApp('/')
    await user.click(await screen.findByRole('button', { name: 'Shopify' }))
    await waitFor(() => expect(lastSearch(calls).get('company')).toBe('Shopify'))
    await user.click(screen.getByRole('button', { name: 'Show all companies, not just Shopify' }))
    await waitFor(() => expect(lastSearch(calls).get('company')).toBeNull())
  })

  it('asks for the past week, and offers to clear filters when nothing matches', async () => {
    const calls = mockApi({ 'GET /jobs': ({ params }) => (params.get('posted_within_days') ? page([]) : page()) })
    const { user } = renderApp('/')
    await screen.findByText('Backend Intern')
    await user.click(screen.getByRole('button', { name: 'Past week' }))
    expect(await screen.findByText('No internships match those filters.')).toBeInTheDocument()
    expect(lastSearch(calls).get('posted_within_days')).toBe('7')
    await user.click(screen.getAllByRole('button', { name: 'Clear filters' })[0])
    expect(await screen.findByText('Backend Intern')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Past week' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('shows the result count and when postings were last updated', async () => {
    mockApi({ 'GET /jobs': () => ({ ...page(undefined, 1395), updated_at: new Date(Date.now() - 2 * 3600_000).toISOString() }) })
    renderApp('/')
    expect(await screen.findByText('1,395 internships')).toBeInTheDocument()
    expect(screen.getByText(/last updated 2 hours ago/)).toBeInTheDocument()
  })

  it('offers "Hide tracked" only when logged in, and sends it', async () => {
    const calls = mockApi({ 'GET /auth/me': () => ME, 'GET /jobs': () => page(), 'GET /applications': () => [] })
    const { user } = renderApp('/')
    await user.click(await screen.findByLabelText('Hide tracked'))
    await waitFor(() => expect(lastSearch(calls).get('hide_tracked')).toBe('true'))
    expect(screen.queryByRole('link', { name: 'Get started' })).not.toBeInTheDocument()
  })

  it('invites logged-out visitors to sign up, and hides "Hide tracked"', async () => {
    mockApi({ 'GET /jobs': () => page() })
    renderApp('/')
    expect(await screen.findByRole('link', { name: 'Get started' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Hide tracked')).not.toBeInTheDocument()
  })

  it('jumps to the search box on "/"', async () => {
    mockApi({ 'GET /jobs': () => page() })
    const { user } = renderApp('/')
    await screen.findByText('Backend Intern')
    await user.keyboard('/')
    expect(screen.getByLabelText('Search jobs')).toHaveFocus()
    expect(screen.getByLabelText('Search jobs')).toHaveValue('')
  })
})
