import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { ME, mockApi, renderApp } from '../test/utils'

/** A fake server with a session: /auth/me answers 401 until login or sign-up succeeds. */
function sessionApi(extra: Parameters<typeof mockApi>[0] = {}) {
  let loggedIn = false
  const signIn = (status = 200) => () => {
    loggedIn = true
    return [status, { access_token: 'tok', token_type: 'bearer' }]
  }
  return mockApi({
    'GET /auth/me': () => (loggedIn ? ME : [401, { detail: 'Not logged in' }]),
    'POST /auth/login': signIn(),
    'POST /auth/register': signIn(201),
    'GET /applications': () => [],
    ...extra,
  })
}

async function fillLogin(user: ReturnType<typeof renderApp>['user'], password = 'correct-horse') {
  await user.type(await screen.findByLabelText('Email'), 'ada@example.com')
  await user.type(screen.getByLabelText(/^Password/), password)
}

describe('LoginPage', () => {
  it('sends logged-out users from the board to login, then back', async () => {
    sessionApi()
    const { user } = renderApp('/board')
    await fillLogin(user)
    await user.click(screen.getByRole('button', { name: 'Log in' }))
    expect(await screen.findByRole('heading', { name: 'My applications' })).toBeInTheDocument()
    expect(await screen.findByText('ada@example.com')).toBeInTheDocument()
    expect(localStorage.length).toBe(0) // nothing about the session is stored where scripts can read it
  })

  it('registers a new account', async () => {
    const calls = sessionApi()
    const { user } = renderApp('/login')
    await user.click(await screen.findByRole('tab', { name: 'Sign up' }))
    await fillLogin(user)
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByRole('heading', { name: 'My applications' })).toBeInTheDocument()
    expect(calls.find((c) => c.path === '/auth/register')!.body).toEqual({ email: 'ada@example.com', password: 'correct-horse' })
  })

  it('shows the server error on a wrong password', async () => {
    sessionApi({ 'POST /auth/login': () => [401, { detail: 'Wrong email or password' }] })
    const { user } = renderApp('/login')
    await fillLogin(user, 'nope-nope')
    await user.click(screen.getByRole('button', { name: 'Log in' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong email or password')
  })

  it('ignores off-site redirect targets', async () => {
    sessionApi()
    const { user } = renderApp('/login?next=//evil.example')
    await fillLogin(user)
    await user.click(screen.getByRole('button', { name: 'Log in' }))
    expect(await screen.findByRole('heading', { name: 'My applications' })).toBeInTheDocument()
  })

  it('logs out', async () => {
    const calls = sessionApi({ 'POST /auth/logout': () => [204, null] })
    const { user } = renderApp('/login')
    await fillLogin(user)
    await user.click(screen.getByRole('button', { name: 'Log in' }))
    await user.click(await screen.findByRole('button', { name: 'Log out' }))
    expect(await screen.findByRole('link', { name: 'Log in' })).toBeInTheDocument()
    expect(calls.some((c) => c.path === '/auth/logout')).toBe(true)
  })

  it('opens on sign-up from a sign-up link, and can show the password', async () => {
    mockApi({})
    const { user } = renderApp('/login?mode=signup')
    expect(await screen.findByRole('heading', { name: 'Create your free account' })).toBeInTheDocument()
    const password = screen.getByLabelText('Password')
    expect(password).toHaveAttribute('type', 'password')
    await user.click(screen.getByRole('button', { name: 'Show' }))
    expect(password).toHaveAttribute('type', 'text')
    await user.click(screen.getByRole('button', { name: 'Hide' }))
    expect(password).toHaveAttribute('type', 'password')
  })

  it('shows a not-found page with a way home', async () => {
    mockApi({})
    renderApp('/no-such-page')
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Browse internships' })).toHaveAttribute('href', '/')
  })
})
