import type { ReactNode } from 'react'

export const inputClass =
  'mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100'
export const primaryButton =
  'w-full rounded-lg bg-indigo-600 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50'

export function AuthCard({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className="mx-auto mt-12 max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      {title && <h1 className="mb-4 text-lg font-semibold">{title}</h1>}
      {children}
    </div>
  )
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <p role="alert" className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">
      {message}
    </p>
  )
}
