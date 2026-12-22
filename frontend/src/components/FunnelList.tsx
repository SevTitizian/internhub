import { useState } from 'react'

import type { FunnelStage } from '../api/types'
import { percent } from '../lib/stats'

/** Meter list: each stage's share of applications, on a lighter track of the same hue. */
export default function FunnelList({ funnel }: { funnel: FunnelStage[] }) {
  const [active, setActive] = useState<string | null>(null)
  const applied = funnel[0]?.count ?? 0
  return (
    <ul className="space-y-3.5">
      {funnel.map((s) => {
        const share = percent(s.count, applied)
        return (
          <li
            key={s.stage}
            tabIndex={0}
            aria-label={`${s.label}: ${s.count} of ${applied} applications, ${share}`}
            onPointerEnter={() => setActive(s.stage)}
            onPointerLeave={() => setActive(null)}
            onFocus={() => setActive(s.stage)}
            onBlur={() => setActive(null)}
            className="relative grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 sm:grid-cols-[minmax(0,11rem)_1fr_3rem]"
          >
            <span className="col-start-1 row-start-1 truncate text-sm text-slate-700">{s.label}</span>
            {/* below the name on narrow screens, between name and figure on wider ones */}
            <span className="col-span-2 row-start-2 h-2.5 overflow-hidden rounded-full bg-indigo-100 sm:col-span-1 sm:col-start-2 sm:row-start-1">
              <span
                className="block h-full rounded-full bg-indigo-600"
                style={{ width: applied ? `${(s.count / applied) * 100}%` : 0 }}
              />
            </span>
            <span className="col-start-2 row-start-1 text-right text-sm font-medium tabular-nums text-slate-900 sm:col-start-3">{share}</span>
            {active === s.stage && (
              <div
                role="tooltip"
                className="pointer-events-none absolute -top-11 left-0 z-10 sm:left-44 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs shadow-md"
              >
                <span className="text-sm font-semibold text-slate-900">{s.count}</span>
                <span className="text-slate-500"> of {applied} applications</span>
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
