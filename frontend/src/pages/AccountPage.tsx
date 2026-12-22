import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'

import { useAuth } from '../auth/useAuth'
import { FormError, inputClass } from '../components/AuthCard'
import { formatDate } from '../lib/format'
import { usePageTitle } from '../lib/usePageTitle'

export default function AccountPage() {
  usePageTitle('Account')
  const { user, deleteAccount } = useAuth()
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!confirm('Delete your account and every application in it? This can’t be undone.')) return
    setError(null)
    setBusy(true)
    try {
      await deleteAccount(password)
      navigate('/', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Account</h1>
        <p className="text-sm text-slate-500">
          {user?.email}
          {user && ` · joined ${formatDate(user.created_at.slice(0, 10))}`}
        </p>
      </div>
      <section className="rounded-xl border border-rose-200 bg-white p-5 shadow-sm">
        <h2 className="font-medium text-rose-700">Delete account</h2>
        <p className="mb-4 text-sm text-slate-600">
          Removes your account and all your applications, notes and history for good.
        </p>
        <form onSubmit={submit} className="space-y-3">
          <label className="block text-sm font-medium">
            Your password
            <input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} />
          </label>
          <FormError message={error} />
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-500 disabled:opacity-50"
          >
            {busy ? 'Deleting…' : 'Delete my account'}
          </button>
        </form>
      </section>
    </div>
  )
}
