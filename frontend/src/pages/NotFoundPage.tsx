import { Link } from 'react-router'

import { usePageTitle } from '../lib/usePageTitle'

export default function NotFoundPage() {
  usePageTitle('Page not found')
  return (
    <div className="mx-auto mt-16 max-w-sm text-center">
      <p className="text-sm font-medium text-indigo-600">404</p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">Page not found</h1>
      <p className="mt-2 text-sm text-slate-600">That link doesn’t go anywhere. The internships are this way:</p>
      <Link to="/" className="mt-5 inline-block rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500">
        Browse internships
      </Link>
    </div>
  )
}
