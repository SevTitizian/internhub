import { useState } from 'react'

import type { WeekCount } from '../api/types'
import { shortDate } from '../lib/format'
import { countTicks } from '../lib/stats'

/** Column chart of applications per week: one series, so no legend; hover or focus a column for its value. */
export default function WeeklyChart({ weeks }: { weeks: WeekCount[] }) {
  const [active, setActive] = useState<number | null>(null)
  const ticks = countTicks(Math.max(0, ...weeks.map((w) => w.count)))
  const top = ticks.at(-1)!
  const peak = weeks.reduce((best, w, i) => (w.count > weeks[best].count ? i : best), 0)

  return (
    <div className="relative pl-8" onPointerLeave={() => setActive(null)}>
      {/* plot */}
      <div className="relative h-44">
        {ticks.map((t) => (
          <div key={t} className="absolute inset-x-0 border-t border-slate-200" style={{ bottom: `${(t / top) * 100}%` }}>
            <span className="absolute -left-8 w-6 -translate-y-1/2 text-right text-xs tabular-nums text-slate-500">{t}</span>
          </div>
        ))}
        <div className="absolute inset-0 flex items-end">
          {weeks.map((w, i) => (
            <div
              key={w.week_start}
              tabIndex={0}
              role="img"
              aria-label={`Week of ${shortDate(w.week_start)}: ${w.count} ${w.count === 1 ? 'application' : 'applications'}`}
              onPointerEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              className="group relative flex h-full flex-1 items-end justify-center px-px outline-none"
            >
              {w.count > 0 && (
                <div
                  className={`w-full max-w-6 rounded-t bg-indigo-600 transition-opacity ${
                    active !== null && active !== i ? 'opacity-60' : ''
                  } group-focus-visible:ring-2 group-focus-visible:ring-indigo-300`}
                  style={{ height: `${(w.count / top) * 100}%` }}
                />
              )}
              {/* one direct label, on the busiest week */}
              {i === peak && w.count > 0 && active === null && (
                <span
                  className="absolute text-xs font-medium text-slate-700"
                  style={{ bottom: `calc(${(w.count / top) * 100}% + 4px)` }}
                >
                  {w.count}
                </span>
              )}
              {active === i && (
                <div
                  role="tooltip"
                  className="pointer-events-none absolute z-10 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs shadow-md"
                  style={{ bottom: `calc(${(w.count / top) * 100}% + 8px)` }}
                >
                  <div className="text-sm font-semibold text-slate-900">{w.count}</div>
                  <div className="text-slate-500">Week of {shortDate(w.week_start)}</div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
      {/* x axis: every other week, so labels never collide */}
      <div className="mt-1.5 flex">
        {weeks.map((w, i) => (
          <span key={w.week_start} className="flex-1 whitespace-nowrap text-center text-xs text-slate-500">
            {(weeks.length - 1 - i) % 2 === 0 ? shortDate(w.week_start) : ''}
          </span>
        ))}
      </div>
    </div>
  )
}
