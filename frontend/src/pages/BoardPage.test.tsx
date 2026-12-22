import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import type { Application, ApplicationUpdate } from '../api/types'
import { localToday } from '../lib/format'
import { application, logIn, ME, mockApi, renderApp } from '../test/utils'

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
    logIn()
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
    logIn()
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
    logIn()
    boardApi([application({ company: 'Stripe', title: 'API Intern' })], () => [500, { detail: 'Database is down' }])
    const { user } = renderApp('/board')

    await user.click(await screen.findByRole('button', { name: /API Intern at Stripe/ }))
    await user.selectOptions(screen.getByLabelText('Status'), 'offer')

    // The panel the user is looking at reports the error, and the card goes back to its column.
    expect(await within(screen.getByRole('dialog')).findByText(/Couldn’t save: Database is down/)).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Saved' })).getByText('API Intern')).toBeInTheDocument()
  })

  it('saves notes', async () => {
    logIn()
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
    logIn()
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
})
