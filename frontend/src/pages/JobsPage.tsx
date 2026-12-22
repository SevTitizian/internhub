import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'

import { api } from '../api/client'
import type { Application, Country, Job, JobSort } from '../api/types'
import { useAuth } from '../auth/useAuth'
import CompanyLogo from '../components/CompanyLogo'
import { isNew, timeAgo } from '../lib/format'
import { usePageTitle } from '../lib/usePageTitle'
import { STATUS_LABEL } from '../lib/status'

const COUNTRIES: { code: Country; label: string }[] = [
  { code: 'US', label: 'United States' },
  { code: 'CA', label: 'Canada' },
  { code: 'GB', label: 'United Kingdom' },
]
const PAGE_SIZE = 25
const RECENT_DAYS = 7

/** With a search, results come back best match first; without one there is nothing to rank by. */
const defaultSort = (q: string): JobSort => (q ? 'relevance' : 'newest')

/** Filters live in the URL, so a search can be bookmarked or shared. */
function useJobFilters() {
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const sortParam = params.get('sort') as JobSort | null
  const filters = {
    q,
    country: params.getAll('country') as Country[],
    company: params.get('company') ?? '',
    has_salary: params.get('has_salary') === 'true',
    recent: params.get('recent') === 'true',
    hide_tracked: params.get('hide_tracked') === 'true',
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
    if (next.company) out.set('company', next.company)
    if (next.has_salary) out.set('has_salary', 'true')
    if (next.recent) out.set('recent', 'true')
    if (next.hide_tracked) out.set('hide_tracked', 'true')
    if (next.sort !== defaultSort(next.q)) out.set('sort', next.sort)
    if (next.page > 1) out.set('page', String(next.page))
    setParams(out, { replace: !('page' in changes) })
  }
  const active = filters.q || filters.country.length || filters.company || filters.has_salary || filters.recent || filters.hide_tracked
  return [filters, update, Boolean(active)] as const
}

function SearchBox({ value, onChange }: { value: string; onChange: (q: string) => void }) {
  const [text, setText] = useState(value)
  const [lastValue, setLastValue] = useState(value)
  const input = useRef<HTMLInputElement>(null)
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
  useEffect(() => {
    // "/" jumps to the search box from anywhere on the page, as on GitHub and YouTube.
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (e.key !== '/' || e.metaKey || e.ctrlKey || target.closest('input, textarea, select, [contenteditable]')) return
      e.preventDefault()
      input.current?.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
  return (
    <div className="relative w-full sm:max-w-sm">
      <input
        ref={input}
        type="search"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && setText('')}
        placeholder="Search roles, companies, cities…"
        aria-label="Search jobs"
        aria-keyshortcuts="/"
        className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-3 pr-9 text-sm shadow-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
      />
      {!text && (
        <kbd className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border border-slate-200 px-1.5 text-xs text-slate-400 sm:block">
          /
        </kbd>
      )}
    </div>
  )
}

function Chip({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={pressed}
      className={`rounded-full border px-3 py-1.5 text-sm ${
        pressed ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400'
      }`}
    >
      {children}
    </button>
  )
}

function Toggle({ checked, onChange, children }: { checked: boolean; onChange: (checked: boolean) => void; children: ReactNode }) {
  // The router applies URL changes in a transition, and until it lands React would put the box back the
  // way it was. Show the click at once, then follow the URL.
  const [shown, setShown] = useState(checked)
  const [lastChecked, setLastChecked] = useState(checked)
  if (checked !== lastChecked) {
    setLastChecked(checked)
    setShown(checked)
  }
  return (
    <label className="flex items-center gap-1.5 px-1 text-sm text-slate-700">
      <input
        type="checkbox"
        checked={shown}
        onChange={(e) => {
          setShown(e.target.checked)
          onChange(e.target.checked)
        }}
        className="accent-indigo-600"
      />
      {children}
    </label>
  )
}

function TrackButton({ job, tracked }: { job: Job; tracked?: Application }) {
  const { isLoggedIn } = useAuth()
  const queryClient = useQueryClient()
  const track = useMutation({
    mutationFn: () => api.createApplication({ job_id: job.id }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['applications'] })
      void queryClient.invalidateQueries({ queryKey: ['jobs'] }) // "Hide tracked" now leaves this one out
    },
  })
  if (!isLoggedIn) {
    return (
      <Link to="/login?next=/" className="whitespace-nowrap text-xs text-slate-500 hover:text-indigo-600">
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

function Intro() {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-indigo-100 bg-indigo-50/60 p-4 text-sm sm:flex-row sm:items-center">
      <p className="text-slate-700">
        <span className="font-medium text-slate-900">Keep track of where you’ve applied.</span> Sign up free to save postings,
        move them from applied to offer on a board, and see your response rate.
      </p>
      <Link
        to="/login?mode=signup&next=/"
        className="shrink-0 self-start rounded-lg bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-500 sm:ml-auto sm:self-auto"
      >
        Get started
      </Link>
    </div>
  )
}

export default function JobsPage() {
  usePageTitle('Jobs')
  const [filters, update, filtered] = useJobFilters()
  const { isLoggedIn, isLoading } = useAuth()
  const { recent, hide_tracked, ...rest } = filters
  const jobs = useQuery({
    queryKey: ['jobs', filters, isLoggedIn],
    queryFn: () =>
      api.listJobs({
        ...rest,
        posted_within_days: recent ? RECENT_DAYS : undefined,
        hide_tracked: hide_tracked && isLoggedIn,
        page_size: PAGE_SIZE,
      }),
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
  const goToPage = (page: number) => {
    update({ page })
    window.scrollTo({ top: 0 })
  }
  const clearFilters = () =>
    update({ q: '', country: [], company: '', has_salary: false, recent: false, hide_tracked: false, sort: 'newest' })
  const pages = jobs.data ? Math.max(1, Math.ceil(jobs.data.total / PAGE_SIZE)) : 1

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Summer 2027 SWE internships</h1>
        <p className="text-sm text-slate-500">
          Pulled from company job boards and the SimplifyJobs list
          {jobs.data?.updated_at ? <>, last updated {timeAgo(jobs.data.updated_at)}.</> : ', refreshed every 6 hours.'}
        </p>
      </div>

      {!isLoggedIn && !isLoading && <Intro />}

      <div className="flex flex-wrap items-center gap-2">
        <SearchBox value={filters.q} onChange={(q) => update({ q })} />
        {COUNTRIES.map(({ code, label }) => (
          <Chip key={code} pressed={filters.country.includes(code)} onClick={() => toggleCountry(code)}>
            {label}
          </Chip>
        ))}
        <Chip pressed={filters.recent} onClick={() => update({ recent: !filters.recent })}>
          Past week
        </Chip>
        <Toggle checked={filters.has_salary} onChange={(has_salary) => update({ has_salary })}>
          Salary listed
        </Toggle>
        {isLoggedIn && (
          <Toggle checked={filters.hide_tracked} onChange={(hide_tracked) => update({ hide_tracked })}>
            Hide tracked
          </Toggle>
        )}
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

      {(filters.company || jobs.data) && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600" aria-live="polite">
          {jobs.data && (
            <span>
              {jobs.data.total.toLocaleString()} {jobs.data.total === 1 ? 'internship' : 'internships'}
            </span>
          )}
          {filters.company && (
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-200/70 py-0.5 pl-2.5 pr-1 text-slate-700">
              {filters.company}
              <button
                onClick={() => update({ company: '' })}
                aria-label={`Show all companies, not just ${filters.company}`}
                className="rounded-full px-1.5 text-slate-500 hover:bg-slate-300 hover:text-slate-900"
              >
                ×
              </button>
            </span>
          )}
          {filtered && (
            <button onClick={clearFilters} className="text-indigo-600 hover:underline">
              Clear filters
            </button>
          )}
        </div>
      )}

      {jobs.isError ? (
        <p className="rounded-lg bg-rose-50 p-4 text-sm text-rose-700">Couldn’t load jobs: {jobs.error.message}</p>
      ) : (
        <div className={`overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm ${jobs.isFetching ? 'opacity-70' : ''}`}>
          {/* One table for every screen: on phones each row becomes a card. */}
          <table className="block w-full text-left text-sm sm:table">
            <thead className="hidden border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500 sm:table-header-group">
              <tr>
                <th className="px-4 py-2.5 font-medium">Company</th>
                <th className="px-4 py-2.5 font-medium">Role</th>
                <th className="px-4 py-2.5 font-medium">Location</th>
                <th className="px-4 py-2.5 font-medium">Posted</th>
                <th className="px-4 py-2.5 font-medium" aria-label="Track" />
              </tr>
            </thead>
            <tbody className="block divide-y divide-slate-100 sm:table-row-group">
              {jobs.data?.items.map((job) => (
                <tr
                  key={job.id}
                  className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 px-4 py-3 hover:bg-slate-50 sm:table-row sm:p-0"
                >
                  <td className="sm:px-4 sm:py-2.5">
                    <button
                      onClick={() => update({ company: job.company })}
                      title={`Show only ${job.company}`}
                      className="flex items-center gap-2.5 text-left font-medium hover:text-indigo-600"
                    >
                      <CompanyLogo company={job.company} domain={job.domain} />
                      {job.company}
                    </button>
                  </td>
                  <td className="col-span-2 sm:max-w-md sm:px-4 sm:py-2.5">
                    <a href={job.url} target="_blank" rel="noreferrer" className="hover:text-indigo-600 hover:underline">
                      {job.title}
                    </a>
                    {isNew(job.posted_at) && (
                      <span className="ml-2 rounded bg-indigo-50 px-1.5 py-0.5 align-middle text-[11px] font-medium text-indigo-700">
                        New
                      </span>
                    )}
                    {job.salary && <div className="text-xs text-emerald-700">{job.salary}</div>}
                  </td>
                  <td className="truncate text-slate-600 sm:max-w-xs sm:px-4 sm:py-2.5" title={job.location}>
                    {job.location}
                  </td>
                  <td className="whitespace-nowrap text-right text-slate-500 sm:px-4 sm:py-2.5 sm:text-left">{timeAgo(job.posted_at)}</td>
                  <td className="col-start-2 row-start-1 self-center text-right sm:px-4 sm:py-2.5">
                    <TrackButton job={job} tracked={trackedByJob.get(job.id)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {jobs.isPending && <p className="p-6 text-center text-sm text-slate-500">Loading…</p>}
          {jobs.data?.items.length === 0 && (
            <div className="p-8 text-center text-sm text-slate-500">
              <p>No internships match those filters.</p>
              {filtered && (
                <button onClick={clearFilters} className="mt-2 text-indigo-600 hover:underline">
                  Clear filters
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {jobs.data && jobs.data.total > 0 && (
        <div className="flex items-center justify-between text-sm text-slate-600">
          <span>
            Page {filters.page} of {pages}
          </span>
          <div className="flex gap-2">
            <button
              onClick={() => goToPage(filters.page - 1)}
              disabled={filters.page <= 1}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 disabled:opacity-40"
            >
              Previous
            </button>
            <button
              onClick={() => goToPage(filters.page + 1)}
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
