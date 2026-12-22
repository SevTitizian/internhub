import { act, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import type { Stats } from '../api/types'
import { lastMondays } from '../lib/format'
import { logIn, ME, mockApi, renderApp } from '../test/utils'

const thisWeek = lastMondays(1)[0]

function stats(overrides: Partial<Stats> = {}): Stats {
  return {
    tracked: 14, applied: 12, responded: 5, response_rate: 5 / 12, median_days_to_response: 9, offers: 1,
    by_status: { saved: 2, applied: 6, oa: 1, interview: 2, offer: 1, rejected: 2, withdrawn: 0 },
    weekly: [{ week_start: thisWeek, count: 4 }],
    funnel: [
      { stage: 'applied', label: 'Applied', count: 12 },
      { stage: 'positive', label: 'Got an OA or interview', count: 4 },
      { stage: 'interview', label: 'Interviewed', count: 3 },
      { stage: 'offer', label: 'Offer', count: 1 },
    ],
    ...overrides,
  }
}

describe('StatsPage', () => {
  it('shows headline numbers', async () => {
    logIn()
    mockApi({ 'GET /auth/me': () => ME, 'GET /stats': () => stats() })
    renderApp('/stats')
    expect(await screen.findByText('42%')).toBeInTheDocument() // 5 of 12 heard back
    expect(screen.getByText('5 heard back')).toBeInTheDocument()
    expect(screen.getByText('9 days')).toBeInTheDocument()
  })

  it('labels each week and funnel stage for screen readers, and shows a tooltip on focus', async () => {
    logIn()
    mockApi({ 'GET /auth/me': () => ME, 'GET /stats': () => stats() })
    renderApp('/stats')
    const column = await screen.findByRole('img', { name: /: 4 applications$/ })
    expect(screen.getAllByRole('img', { name: /^Week of/ })).toHaveLength(12)

    act(() => column.focus())
    expect(within(column).getByRole('tooltip')).toHaveTextContent('4')
    expect(screen.getByLabelText('Interviewed: 3 of 12 applications, 25%')).toBeInTheDocument()
  })

  it('has the same numbers in a table view', async () => {
    logIn()
    mockApi({ 'GET /auth/me': () => ME, 'GET /stats': () => stats() })
    const { user } = renderApp('/stats')
    await user.click(await screen.findByText('Show the data as tables'))
    const funnelTable = screen.getByRole('table', { name: 'How far applications get' })
    const offerRow = within(funnelTable).getByText('Offer').closest('tr')!
    expect(within(offerRow).getByText('8%')).toBeInTheDocument()
    expect(within(screen.getByRole('table', { name: 'Applications per week' })).getAllByRole('row')).toHaveLength(13)
  })

  it('explains the empty state', async () => {
    logIn()
    mockApi({
      'GET /auth/me': () => ME,
      'GET /stats': () => stats({ tracked: 2, applied: 0, responded: 0, response_rate: null, median_days_to_response: null, weekly: [] }),
    })
    renderApp('/stats')
    expect(await screen.findByText(/Stats show up once you’ve applied somewhere/)).toBeInTheDocument()
  })

  it('requires login', async () => {
    mockApi({})
    renderApp('/stats')
    expect(await screen.findByRole('button', { name: 'Log in' })).toBeInTheDocument()
  })
})
