import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'

import { useAuth } from '../auth/useAuth'
import { AuthCard, FormError, inputClass, primaryButton } from '../components/AuthCard'
import { usePageTitle } from '../lib/usePageTitle'

export default function ResetPasswordPage() {
  usePageTitle('Choose a new password')
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const { resetPassword } = useAuth()
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (!token) {
    return (
      <AuthCard title="Reset link missing">
        <p className="text-sm text-slate-600">Open the link from your email, or ask for a new one.</p>
        <Link to="/forgot-password" className="mt-4 inline-block text-sm text-indigo-600 hover:underline">
          Send a new link
        </Link>
      </AuthCard>
    )
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (password !== confirm) {
      setError('The two passwords don’t match')
      return
    }
    setError(null)
    setBusy(true)
    try {
      await resetPassword(token, password)
      navigate('/board', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
      setBusy(false)
    }
  }

  return (
    <AuthCard title="Choose a new password">
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-medium">
          New password
          <input type="password" required minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} />
          <span className="mt-1 block text-xs font-normal text-slate-500">At least 8 characters. This logs you out on other devices.</span>
        </label>
        <label className="block text-sm font-medium">
          Repeat it
          <input type="password" required minLength={8} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={inputClass} />
        </label>
        <FormError message={error} />
        {error?.includes('expired') && (
          <Link to="/forgot-password" className="block text-sm text-indigo-600 hover:underline">
            Send a new link
          </Link>
        )}
        <button type="submit" disabled={busy} className={primaryButton}>
          {busy ? 'Saving…' : 'Save new password'}
        </button>
      </form>
    </AuthCard>
  )
}
