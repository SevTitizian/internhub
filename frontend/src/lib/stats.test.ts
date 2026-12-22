import { describe, expect, it } from 'vitest'

import { lastMondays } from './format'
import { countTicks, fillWeeks, percent } from './stats'

describe('stats helpers', () => {
  it('countTicks gives clean integer steps', () => {
    expect(countTicks(0)).toEqual([0, 1])
    expect(countTicks(3)).toEqual([0, 1, 2, 3])
    expect(countTicks(7)).toEqual([0, 2, 4, 6, 8])
    expect(countTicks(13)).toEqual([0, 5, 10, 15])
    expect(countTicks(38)).toEqual([0, 10, 20, 30, 40])
  })

  it('lastMondays ends with this week and starts on Mondays', () => {
    const wednesday = new Date(2026, 11, 23) // Dec 23 2026
    const weeks = lastMondays(3, wednesday)
    expect(weeks).toEqual(['2026-12-07', '2026-12-14', '2026-12-21'])
    expect(lastMondays(1, new Date(2026, 11, 27))).toEqual(['2026-12-21']) // Sunday belongs to that week
  })

  it('fillWeeks fills missing weeks with zero and drops older ones', () => {
    const now = new Date(2026, 11, 23)
    const weeks = fillWeeks([{ week_start: '2026-12-14', count: 3 }, { week_start: '2025-01-06', count: 9 }], now)
    expect(weeks).toHaveLength(12)
    expect(weeks.at(-2)).toEqual({ week_start: '2026-12-14', count: 3 })
    expect(weeks.reduce((n, w) => n + w.count, 0)).toBe(3)
  })

  it('percent', () => {
    expect(percent(1, 3)).toBe('33%')
    expect(percent(0, 0)).toBe('—')
  })
})
