import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'

import { api } from '../api/client'
import { AuthCard, FormError, inputClass, primaryButton } from '../components/AuthCard'

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      setSent((await api.forgotPassword(email)).detail)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setBusy(false)
    }
  }

  if (sent) {
    return (
      <AuthCard title="Check your email">
        <p className="text-sm text-slate-600">{sent} The link works once, for 30 minutes.</p>
        <Link to="/login" className="mt-4 inline-block text-sm text-indigo-600 hover:underline">
          Back to log in
        </Link>
      </AuthCard>
    )
  }
  return (
    <AuthCard title="Reset your password">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-slate-600">Enter your account’s email and we’ll send you a link to choose a new password.</p>
        <label className="block text-sm font-medium">
          Email
          <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
        </label>
        <FormError message={error} />
        <button type="submit" disabled={busy} className={primaryButton}>
          {busy ? 'Sending…' : 'Send reset link'}
        </button>
      </form>
    </AuthCard>
  )
}
