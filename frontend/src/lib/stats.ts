import type { WeekCount } from '../api/types'
import { lastMondays } from './format'

const WEEKS = 12

/** Clean integer ticks for a count axis: 0..max in at most 4 steps of 1, 2, 5, 10, 20... */
export function countTicks(max: number): number[] {
  const steps = [1, 2, 5]
  let step = 1
  for (let scale = 1; ; scale *= 10) {
    const found = steps.map((s) => s * scale).find((s) => s * 4 >= max)
    if (found) {
      step = found
      break
    }
  }
  const top = Math.max(step, Math.ceil(max / step) * step)
  return Array.from({ length: top / step + 1 }, (_, i) => i * step)
}

export function fillWeeks(weekly: WeekCount[], now?: Date): WeekCount[] {
  const counts = new Map(weekly.map((w) => [w.week_start, w.count]))
  return lastMondays(WEEKS, now).map((week_start) => ({ week_start, count: counts.get(week_start) ?? 0 }))
}

export function percent(part: number, whole: number): string {
  return whole ? `${Math.round((part / whole) * 100)}%` : '—'
}
