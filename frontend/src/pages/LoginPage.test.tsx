import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { ME, mockApi, renderApp } from '../test/utils'

describe('LoginPage', () => {
  it('sends logged-out users from the board to login, then back', async () => {
    mockApi({
      'POST /auth/login': () => ({ access_token: 'tok', token_type: 'bearer' }),
      'GET /auth/me': () => ME,
      'GET /applications': () => [],
    })
    const { user } = renderApp('/board')
    await user.type(await screen.findByLabelText('Email'), 'ada@example.com')
    await user.type(screen.getByLabelText('Password'), 'correct-horse')
    await user.click(screen.getByRole('button', { name: 'Log in' }))

    expect(await screen.findByRole('heading', { name: 'My applications' })).toBeInTheDocument()
    expect(localStorage.getItem('internhub.token')).toBe('tok')
    expect(await screen.findByText('ada@example.com')).toBeInTheDocument()
  })

  it('registers a new account', async () => {
    const calls = mockApi({
      'POST /auth/register': () => [201, { access_token: 'new', token_type: 'bearer' }],
      'GET /auth/me': () => ME,
      'GET /applications': () => [],
    })
    const { user } = renderApp('/login')
    await user.click(screen.getByRole('tab', { name: 'Sign up' }))
    await user.type(screen.getByLabelText('Email'), 'ada@example.com')
    await user.type(screen.getByLabelText(/Password/), 'correct-horse')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByRole('heading', { name: 'My applications' })).toBeInTheDocument()
    expect(calls.find((c) => c.path === '/auth/register')!.body).toEqual({ email: 'ada@example.com', password: 'correct-horse' })
  })

  it('shows the server error on a wrong password', async () => {
    mockApi({ 'POST /auth/login': () => [401, { detail: 'Wrong email or password' }] })
    const { user } = renderApp('/login')
    await user.type(screen.getByLabelText('Email'), 'ada@example.com')
    await user.type(screen.getByLabelText('Password'), 'nope-nope')
    await user.click(screen.getByRole('button', { name: 'Log in' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong email or password')
    expect(localStorage.getItem('internhub.token')).toBeNull()
  })

  it('ignores off-site redirect targets', async () => {
    mockApi({
      'POST /auth/login': () => ({ access_token: 'tok', token_type: 'bearer' }),
      'GET /auth/me': () => ME,
      'GET /applications': () => [],
    })
    const { user } = renderApp('/login?next=//evil.example')
    await user.type(screen.getByLabelText('Email'), 'ada@example.com')
    await user.type(screen.getByLabelText('Password'), 'correct-horse')
    await user.click(screen.getByRole('button', { name: 'Log in' }))
    expect(await screen.findByRole('heading', { name: 'My applications' })).toBeInTheDocument()
  })
})
