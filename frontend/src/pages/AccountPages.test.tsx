import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { ME, mockApi, renderApp } from '../test/utils'

describe('forgot and reset password', () => {
  it('asks for a reset link', async () => {
    const calls = mockApi({ 'POST /auth/forgot-password': () => [202, { detail: 'If that email has an account, a reset link is on its way.' }] })
    const { user } = renderApp('/login')
    await user.click(await screen.findByRole('link', { name: 'Forgot your password?' }))
    await user.type(screen.getByLabelText('Email'), 'ada@example.com')
    await user.click(screen.getByRole('button', { name: 'Send reset link' }))
    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeInTheDocument()
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({ email: 'ada@example.com' })
  })

  it('hides password reset when the site can’t send email', async () => {
    const calls = mockApi({ 'GET /auth/options': () => ({ password_reset: false }) })
    renderApp('/login')
    await screen.findByLabelText('Password')
    await waitFor(() => expect(calls.some((c) => c.path === '/auth/options')).toBe(true))
    await new Promise((r) => setTimeout(r, 20)) // let the answer render
    expect(screen.queryByRole('link', { name: 'Forgot your password?' })).not.toBeInTheDocument()
  })

  it('says so on the reset page when password reset is off', async () => {
    const calls = mockApi({ 'GET /auth/options': () => ({ password_reset: false }) })
    renderApp('/forgot-password')
    expect(await screen.findByRole('heading', { name: 'Password reset isn’t available' })).toBeInTheDocument()
    expect(calls.some((c) => c.method === 'POST')).toBe(false)
  })

  it('sets a new password from the link and signs in', async () => {
    let loggedIn = false
    const calls = mockApi({
      'GET /auth/me': () => (loggedIn ? ME : [401, { detail: 'Not logged in' }]),
      'POST /auth/reset-password': () => {
        loggedIn = true
        return { access_token: 't', token_type: 'bearer' }
      },
      'GET /applications': () => [],
    })
    const { user } = renderApp('/reset-password?token=abc123')
    await user.type(await screen.findByLabelText(/^New password/), 'brand-new-pass')
    await user.type(screen.getByLabelText('Repeat it'), 'brand-new-pass')
    await user.click(screen.getByRole('button', { name: 'Save new password' }))
    expect(await screen.findByRole('heading', { name: 'My applications' })).toBeInTheDocument()
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({ token: 'abc123', password: 'brand-new-pass' })
  })

  it('catches mismatched passwords before sending', async () => {
    const calls = mockApi({})
    const { user } = renderApp('/reset-password?token=abc123')
    await user.type(await screen.findByLabelText(/^New password/), 'brand-new-pass')
    await user.type(screen.getByLabelText('Repeat it'), 'different-pass')
    await user.click(screen.getByRole('button', { name: 'Save new password' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('don’t match')
    expect(calls.some((c) => c.method === 'POST')).toBe(false)
  })

  it('offers a new link when the old one expired', async () => {
    mockApi({ 'POST /auth/reset-password': () => [400, { detail: 'This reset link is invalid or has expired' }] })
    const { user } = renderApp('/reset-password?token=old')
    await user.type(await screen.findByLabelText(/^New password/), 'brand-new-pass')
    await user.type(screen.getByLabelText('Repeat it'), 'brand-new-pass')
    await user.click(screen.getByRole('button', { name: 'Save new password' }))
    expect(await screen.findByRole('link', { name: 'Send a new link' })).toBeInTheDocument()
  })
})

describe('AccountPage', () => {
  it('deletes the account after confirming, then shows the site logged out', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    let loggedIn = true
    const calls = mockApi({
      'GET /auth/me': () => (loggedIn ? ME : [401, { detail: 'Not logged in' }]),
      'DELETE /auth/me': () => {
        loggedIn = false
        return [204, null]
      },
      'GET /jobs': () => ({ items: [], total: 0, page: 1, page_size: 25 }),
    })
    const { user } = renderApp('/account')
    await user.type(await screen.findByLabelText('Your password'), 'correct-horse')
    await user.click(screen.getByRole('button', { name: 'Delete my account' }))
    expect(await screen.findByRole('link', { name: 'Log in' })).toBeInTheDocument()
    expect(calls.find((c) => c.method === 'DELETE')!.body).toEqual({ password: 'correct-horse' })
  })

  it('shows a wrong password', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    mockApi({ 'GET /auth/me': () => ME, 'DELETE /auth/me': () => [403, { detail: 'Wrong password' }] })
    const { user } = renderApp('/account')
    await user.type(await screen.findByLabelText('Your password'), 'nope')
    await user.click(screen.getByRole('button', { name: 'Delete my account' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong password')
  })
})
