import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { Link } from 'react-router'

import { api } from '../api/client'
import FunnelList from '../components/FunnelList'
import WeeklyChart from '../components/WeeklyChart'
import { shortDate } from '../lib/format'
import { fillWeeks, percent } from '../lib/stats'
import { usePageTitle } from '../lib/usePageTitle'

function StatTile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-slate-900">{value}</p>
      {note && <p className="mt-0.5 text-xs text-slate-500">{note}</p>}
    </div>
  )
}

function Card({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="font-medium">{title}</h2>
      <p className="mb-5 text-sm text-slate-500">{subtitle}</p>
      {children}
    </section>
  )
}

export default function StatsPage() {
  usePageTitle('Stats')
  const stats = useQuery({ queryKey: ['stats'], queryFn: api.getStats })

  if (stats.isPending) return <p className="text-sm text-slate-500">Loading…</p>
  if (stats.isError) return <p className="text-sm text-rose-600">Couldn’t load stats: {stats.error.message}</p>

  const s = stats.data
  const weeks = fillWeeks(s.weekly)
  const days = s.median_days_to_response

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Stats</h1>
        <p className="text-sm text-slate-500">How your search is going, from the status changes on your board.</p>
      </div>

      {s.applied === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          Stats show up once you’ve applied somewhere. Move a card to Applied on{' '}
          <Link to="/board" className="text-indigo-600 hover:underline">
            your board
          </Link>
          .
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <StatTile label="Tracked" value={s.tracked.toLocaleString()} />
            <StatTile label="Applied" value={s.applied.toLocaleString()} />
            <StatTile label="Response rate" value={percent(s.responded, s.applied)} note={`${s.responded} heard back`} />
            <StatTile
              label="Median wait for a reply"
              value={days === null ? '—' : `${days} ${days === 1 ? 'day' : 'days'}`}
              note={days === null ? 'No replies yet' : 'From applying to first reply'}
            />
            <StatTile label="Offers" value={s.offers.toLocaleString()} />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Applications per week" subtitle="Last 12 weeks, by the date you applied">
              <WeeklyChart weeks={weeks} />
            </Card>
            <Card title="How far applications get" subtitle="Share of applications that reached each stage">
              <FunnelList funnel={s.funnel} />
            </Card>
          </div>

          <details className="rounded-xl border border-slate-200 bg-white p-5 text-sm shadow-sm">
            <summary className="cursor-pointer font-medium">Show the data as tables</summary>
            <div className="mt-4 grid gap-6 sm:grid-cols-2">
              <table className="w-full">
                <caption className="mb-2 text-left text-slate-500">Applications per week</caption>
                <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
                  <tr><th className="py-1 font-medium">Week of</th><th className="py-1 text-right font-medium">Applications</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {weeks.map((w) => (
                    <tr key={w.week_start}><td className="py-1">{shortDate(w.week_start)}</td><td className="py-1 text-right">{w.count}</td></tr>
                  ))}
                </tbody>
              </table>
              <table className="w-full self-start">
                <caption className="mb-2 text-left text-slate-500">How far applications get</caption>
                <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
                  <tr><th className="py-1 font-medium">Stage</th><th className="py-1 text-right font-medium">Applications</th><th className="py-1 text-right font-medium">Share</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {s.funnel.map((f) => (
                    <tr key={f.stage}><td className="py-1">{f.label}</td><td className="py-1 text-right">{f.count}</td><td className="py-1 text-right">{percent(f.count, s.applied)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </div>
  )
}
