import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'

import { api } from '../api/client'
import type { Application, Country, Job, JobSort } from '../api/types'
import { useAuth } from '../auth/useAuth'
import CompanyLogo from '../components/CompanyLogo'
import { timeAgo } from '../lib/format'
import { STATUS_LABEL } from '../lib/status'

const COUNTRIES: { code: Country; label: string }[] = [
  { code: 'US', label: 'United States' },
  { code: 'CA', label: 'Canada' },
  { code: 'GB', label: 'United Kingdom' },
]
const PAGE_SIZE = 25

/** Filters live in the URL, so a search can be bookmarked or shared. */
/** With a search, results come back best match first; without one there is nothing to rank by. */
const defaultSort = (q: string): JobSort => (q ? 'relevance' : 'newest')

function useJobFilters() {
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const sortParam = params.get('sort') as JobSort | null
  const filters = {
    q,
    country: params.getAll('country') as Country[],
    has_salary: params.get('has_salary') === 'true',
    sort: sortParam && (q || sortParam !== 'relevance') ? sortParam : defaultSort(q),
    page: Number(params.get('page') ?? 1),
  }
  const update = (changes: Partial<typeof filters>) => {
    const next = { ...filters, page: 1, ...changes }
    // Starting a search ranks by best match; clearing it drops a ranking it no longer has.
    const searchChanged = changes.q !== undefined && changes.q !== filters.q
    if (searchChanged && changes.sort === undefined && (!filters.q || next.sort === 'relevance')) {
      next.sort = defaultSort(next.q)
    }
    const out = new URLSearchParams()
    if (next.q) out.set('q', next.q)
    next.country.forEach((c) => out.append('country', c))
    if (next.has_salary) out.set('has_salary', 'true')
    if (next.sort !== defaultSort(next.q)) out.set('sort', next.sort)
    if (next.page > 1) out.set('page', String(next.page))
    setParams(out, { replace: true })
  }
  return [filters, update] as const
}

function SearchBox({ value, onChange }: { value: string; onChange: (q: string) => void }) {
  const [text, setText] = useState(value)
  const [lastValue, setLastValue] = useState(value)
  if (value !== lastValue) {
    // The URL changed from outside (back button, a link): show that search.
    setLastValue(value)
    setText(value)
  }
  useEffect(() => {
    if (text === value) return
    const timer = setTimeout(() => onChange(text), 300)
    return () => clearTimeout(timer)
  }, [text, value, onChange])
  return (
    <input
      type="search"
      value={text}
      onChange={(e) => setText(e.target.value)}
      placeholder="Search roles, companies, cities…"
      aria-label="Search jobs"
      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 sm:max-w-sm"
    />
  )
}

function TrackButton({ job, tracked }: { job: Job; tracked?: Application }) {
  const { isLoggedIn } = useAuth()
  const queryClient = useQueryClient()
  const track = useMutation({
    mutationFn: () => api.createApplication({ job_id: job.id }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['applications'] }),
  })
  if (!isLoggedIn) {
    return (
      <Link to="/login?next=/" className="text-xs text-slate-500 hover:text-indigo-600">
        Log in to track
      </Link>
    )
  }
  if (tracked) {
    return (
      <Link to="/board" className="whitespace-nowrap rounded-md bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700">
        {STATUS_LABEL[tracked.status]}
      </Link>
    )
  }
  return (
    <button
      onClick={() => track.mutate()}
      disabled={track.isPending}
      aria-label={`Track ${job.title} at ${job.company}`}
      className="rounded-md border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700 hover:border-indigo-500 hover:text-indigo-600 disabled:opacity-50"
    >
      {track.isPending ? 'Saving…' : track.isError ? 'Retry' : 'Track'}
    </button>
  )
}

export default function JobsPage() {
  const [filters, update] = useJobFilters()
  const { isLoggedIn } = useAuth()
  const jobs = useQuery({
    queryKey: ['jobs', filters],
    queryFn: () => api.listJobs({ ...filters, page_size: PAGE_SIZE }),
    placeholderData: keepPreviousData,
  })
  const applications = useQuery({
    queryKey: ['applications'],
    queryFn: () => api.listApplications(),
    enabled: isLoggedIn,
  })
  const trackedByJob = new Map(applications.data?.filter((a) => a.job_id).map((a) => [a.job_id, a]))

  const toggleCountry = (code: Country) =>
    update({ country: filters.country.includes(code) ? filters.country.filter((c) => c !== code) : [...filters.country, code] })
  const pages = jobs.data ? Math.max(1, Math.ceil(jobs.data.total / PAGE_SIZE)) : 1

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Summer 2027 SWE internships</h1>
        <p className="text-sm text-slate-500">
          Pulled from company job boards and the SimplifyJobs list, refreshed on a schedule.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <SearchBox value={filters.q} onChange={(q) => update({ q })} />
        {COUNTRIES.map(({ code, label }) => (
          <button
            key={code}
            onClick={() => toggleCountry(code)}
            aria-pressed={filters.country.includes(code)}
            className={`rounded-full border px-3 py-1.5 text-sm ${
              filters.country.includes(code)
                ? 'border-indigo-600 bg-indigo-600 text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400'
            }`}
          >
            {label}
          </button>
        ))}
        <label className="flex items-center gap-1.5 px-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={filters.has_salary}
            onChange={(e) => update({ has_salary: e.target.checked })}
            className="accent-indigo-600"
          />
          Salary listed
        </label>
        <select
          value={filters.sort}
          onChange={(e) => update({ sort: e.target.value as JobSort })}
          aria-label="Sort"
          className="ml-auto rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm"
        >
          {filters.q && <option value="relevance">Best match</option>}
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="company">Company A–Z</option>
        </select>
      </div>

      {jobs.isError ? (
        <p className="rounded-lg bg-rose-50 p-4 text-sm text-rose-700">Couldn’t load jobs: {jobs.error.message}</p>
      ) : (
        <div className={`overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm ${jobs.isFetching ? 'opacity-70' : ''}`}>
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5 font-medium">Company</th>
                <th className="px-4 py-2.5 font-medium">Role</th>
                <th className="px-4 py-2.5 font-medium">Location</th>
                <th className="px-4 py-2.5 font-medium">Posted</th>
                <th className="px-4 py-2.5 font-medium" aria-label="Track" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {jobs.data?.items.map((job) => (
                <tr key={job.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2.5 font-medium">
                      <CompanyLogo company={job.company} domain={job.domain} />
                      {job.company}
                    </div>
                  </td>
                  <td className="max-w-md px-4 py-2.5">
                    <a href={job.url} target="_blank" rel="noreferrer" className="hover:text-indigo-600 hover:underline">
                      {job.title}
                    </a>
                    {job.salary && <div className="text-xs text-emerald-700">{job.salary}</div>}
                  </td>
                  <td className="max-w-xs truncate px-4 py-2.5 text-slate-600" title={job.location}>
                    {job.location}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-slate-500">{timeAgo(job.posted_at)}</td>
                  <td className="px-4 py-2.5 text-right">
                    <TrackButton job={job} tracked={trackedByJob.get(job.id)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {jobs.isPending && <p className="p-6 text-center text-sm text-slate-500">Loading…</p>}
          {jobs.data?.items.length === 0 && <p className="p-6 text-center text-sm text-slate-500">No jobs match those filters.</p>}
        </div>
      )}

      {jobs.data && jobs.data.total > 0 && (
        <div className="flex items-center justify-between text-sm text-slate-600">
          <span>
            {jobs.data.total.toLocaleString()} jobs · page {filters.page} of {pages}
          </span>
          <div className="flex gap-2">
            <button
              onClick={() => update({ page: filters.page - 1 })}
              disabled={filters.page <= 1}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 disabled:opacity-40"
            >
              Previous
            </button>
            <button
              onClick={() => update({ page: filters.page + 1 })}
              disabled={filters.page >= pages}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
