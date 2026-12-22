import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { Application, ApplicationUpdate } from '../api/types'
import { isoDate, localToday } from '../lib/format'
import { application, ME, mockApi, renderApp } from '../test/utils'

function boardApi(apps: Application[], patch?: (id: number, changes: ApplicationUpdate) => [number, unknown] | unknown) {
  return mockApi({
    'GET /auth/me': () => ME,
    'GET /applications': () => apps,
    'PATCH /applications/:id': ({ path, body }) => {
      const id = Number(path.split('/').at(-1))
      if (patch) return patch(id, body as ApplicationUpdate)
      const app = apps.find((a) => a.id === id)!
      Object.assign(app, body)
      return { ...app }
    },
    'POST /applications': ({ body }) => [201, application(body as Partial<Application>)],
  })
}

describe('BoardPage', () => {
  it('puts each application in its status column', async () => {
    boardApi([
      application({ company: 'Stripe', title: 'API Intern', status: 'applied' }),
      application({ company: 'Figma', title: 'Design Eng Intern', status: 'interview' }),
    ])
    renderApp('/board')
    const applied = await screen.findByRole('region', { name: 'Applied' })
    expect(within(applied).getByText('API Intern')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Interview' })).getByText('Design Eng Intern')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Saved' })).queryAllByRole('button')).toHaveLength(0)
  })

  it('moves a card when its status changes, filling in a local applied date', async () => {
    const app = application({ company: 'Stripe', title: 'API Intern' })
    const calls = boardApi([app])
    const { user } = renderApp('/board')

    await user.click(await screen.findByRole('button', { name: /API Intern at Stripe/ }))
    const panel = screen.getByRole('dialog', { name: 'API Intern at Stripe' })
    await user.selectOptions(within(panel).getByLabelText('Status'), 'oa')

    await waitFor(() =>
      expect(within(screen.getByRole('region', { name: 'Online assessment' })).getByText('API Intern')).toBeInTheDocument(),
    )
    expect(calls.find((c) => c.method === 'PATCH')!.body).toEqual({ status: 'oa', applied_on: localToday() })
    expect(within(panel).getByLabelText('Applied on')).toHaveValue(localToday())
  })

  it('moves the card back if the server refuses', async () => {
    boardApi([application({ company: 'Stripe', title: 'API Intern' })], () => [500, { detail: 'Database is down' }])
    const { user } = renderApp('/board')

    await user.click(await screen.findByRole('button', { name: /API Intern at Stripe/ }))
    await user.selectOptions(screen.getByLabelText('Status'), 'offer')

    // The panel the user is looking at reports the error, and the card goes back to its column.
    expect(await within(screen.getByRole('dialog')).findByText(/Couldn’t save: Database is down/)).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Saved' })).getByText('API Intern')).toBeInTheDocument()
  })

  it('saves notes', async () => {
    const calls = boardApi([application({ company: 'Stripe', title: 'API Intern' })])
    const { user } = renderApp('/board')
    await user.click(await screen.findByRole('button', { name: /API Intern at Stripe/ }))
    const save = screen.getByRole('button', { name: 'Save changes' })
    expect(save).toBeDisabled()
    await user.type(screen.getByLabelText('Notes'), 'Recruiter: Kim')
    await user.click(save)
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ notes: 'Recruiter: Kim' }))
    await waitFor(() => expect(save).toBeDisabled())
  })

  it('adds an application found elsewhere', async () => {
    const calls = boardApi([])
    const { user } = renderApp('/board')
    await user.type(await screen.findByLabelText('Company'), 'Tiny Startup')
    await user.type(screen.getByLabelText('Role'), 'SWE Intern')
    await user.click(screen.getByRole('button', { name: 'Add' }))
    await waitFor(() =>
      expect(calls.find((c) => c.method === 'POST')!.body).toEqual({ company: 'Tiny Startup', title: 'SWE Intern', url: '' }),
    )
    await waitFor(() => expect(screen.getByLabelText('Company')).toHaveValue(''))
  })

  it('shows next steps on cards and in Coming up, soonest first', async () => {
    const inDays = (n: number) => isoDate(new Date(Date.now() + n * 86_400_000))
    boardApi([
      application({ company: 'Stripe', title: 'API Intern', status: 'interview', next_step: 'Final round', next_step_on: inDays(1) }),
      application({ company: 'Figma', title: 'Eng Intern', status: 'oa', next_step: 'OA due', next_step_on: inDays(-2) }),
      application({ company: 'Old', title: 'Intern', status: 'rejected', next_step: 'Nothing', next_step_on: inDays(1) }),
    ])
    renderApp('/board')
    const comingUp = await screen.findByRole('region', { name: 'Coming up' })
    const items = within(comingUp).getAllByRole('button').map((b) => b.textContent)
    expect(items).toHaveLength(2)
    expect(items[0]).toMatch(/overdue.*OA due · Figma/)
    expect(items[1]).toMatch(/Tomorrow.*Final round · Stripe/)
    expect(within(screen.getByRole('region', { name: 'Interview' })).getByText('Final round')).toBeInTheDocument()
  })

  it('says when an application has gone three weeks without a reply', async () => {
    boardApi([
      application({ title: 'Waiting Intern', status: 'applied', applied_on: isoDate(new Date(Date.now() - 22 * 86_400_000)) }),
      application({ title: 'Fresh Intern', status: 'applied', applied_on: localToday() }),
    ])
    renderApp('/board')
    expect(await screen.findByText('No reply in 3 weeks')).toBeInTheDocument()
    expect(screen.getByText('Applied today')).toBeInTheDocument()
  })

  it('filters cards and exports them all as CSV', async () => {
    boardApi([application({ company: 'Stripe', title: 'API Intern' }), application({ company: 'Figma', title: 'Eng Intern' })])
    const createObjectURL = vi.fn((blob: Blob) => {
      void blob
      return 'blob:x'
    })
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }))
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const { user } = renderApp('/board')
    await user.type(await screen.findByLabelText('Filter applications'), 'stri')
    expect(screen.getByText('1 of 2')).toBeInTheDocument()
    expect(screen.queryByText('Eng Intern')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Export CSV' }))
    expect(click).toHaveBeenCalled()
    const csv = await createObjectURL.mock.calls[0][0].text()
    expect(csv).toContain('Stripe,API Intern,Saved')
    expect(csv).toContain('Figma,Eng Intern,Saved') // the export ignores the filter
    click.mockRestore()
  })

  it('points to the jobs list when nothing is tracked', async () => {
    boardApi([])
    renderApp('/board')
    expect(await screen.findByText('Nothing tracked yet')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Export CSV' })).not.toBeInTheDocument()
  })

  it('saves a next step from the panel', async () => {
    const app = application({ company: 'Stripe', title: 'API Intern' })
    const calls = boardApi([app])
    const { user } = renderApp('/board')
    await user.click(await screen.findByRole('button', { name: /API Intern at Stripe/ }))
    const panel = screen.getByRole('dialog')
    await user.type(within(panel).getByLabelText('Next step'), 'OA due')
    await user.type(within(panel).getByLabelText('Next step date'), '2027-01-08')
    await user.click(within(panel).getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ next_step: 'OA due', next_step_on: '2027-01-08' }))
  })
})
