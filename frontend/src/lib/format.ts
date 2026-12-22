const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 86400],
  ['month', 30 * 86400],
  ['week', 7 * 86400],
  ['day', 86400],
  ['hour', 3600],
  ['minute', 60],
]

/** "3 days ago", "yesterday", "just now". */
export function timeAgo(iso: string | null, now: Date = new Date()): string {
  if (!iso) return '—'
  const seconds = (new Date(iso).getTime() - now.getTime()) / 1000
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return rtf.format(Math.round(seconds / size), unit)
  }
  return 'just now'
}

/** "Dec 22, 2026" for a date-only string, without shifting it a day through time zones. */
export function formatDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' })
}

/** Today's date in the user's own time zone, as YYYY-MM-DD. */
export function localToday(now: Date = new Date()): string {
  return isoDate(now)
}

/** YYYY-MM-DD for a local date. */
export function isoDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** The Mondays of the last `count` weeks, oldest first, ending with this week (local time). */
export function lastMondays(count: number, now: Date = new Date()): string[] {
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7))
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(monday)
    d.setDate(monday.getDate() - 7 * (count - 1 - i))
    return isoDate(d)
  })
}

/** "Nov 3" for a YYYY-MM-DD date. */
export function shortDate(isoDay: string): string {
  const [y, m, d] = isoDay.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en', { month: 'short', day: 'numeric' })
}

/** Posted in the last three days: worth flagging, since the earliest applicants get read first. */
export function isNew(iso: string | null, now: Date = new Date()): boolean {
  if (!iso) return false
  const age = now.getTime() - new Date(iso).getTime()
  return age >= 0 && age < 3 * 86_400_000
}
