import { describe, expect, it } from 'vitest'

import { formatDate, localToday, timeAgo } from './format'

describe('format', () => {
  const now = new Date('2026-12-22T12:00:00Z')

  it('timeAgo', () => {
    expect(timeAgo('2026-12-22T11:59:30Z', now)).toBe('just now')
    expect(timeAgo('2026-12-21T12:00:00Z', now)).toBe('yesterday')
    expect(timeAgo('2026-12-01T12:00:00Z', now)).toBe('3 weeks ago')
    expect(timeAgo(null, now)).toBe('—')
  })

  it('formatDate does not shift date-only values across time zones', () => {
    expect(formatDate('2026-11-03')).toBe('Nov 3, 2026')
  })

  it('localToday uses local calendar fields', () => {
    expect(localToday(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05')
  })
})
