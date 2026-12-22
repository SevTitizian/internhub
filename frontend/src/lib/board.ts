import type { Application } from '../api/types'
import { isoDate, shortDate } from './format'
import { STATUS_LABEL } from './status'

const DAY = 86_400_000
/** After this long in Applied with no reply, a card says so: often the sign to follow up or move on. */
export const NO_REPLY_DAYS = 21

/** Whole days from one YYYY-MM-DD date to another. */
function daysBetween(from: string, to: string): number {
  const [a, b] = [from, to].map((d) => {
    const [y, m, day] = d.split('-').map(Number)
    return Date.UTC(y, m - 1, day)
  })
  return Math.round((b - a) / DAY)
}

export type DueTone = 'overdue' | 'soon' | 'later'

/** How to show a next step's date: "Today", "Tomorrow", "In 3 days", "Jan 8", or overdue. */
export function due(isoDay: string, today: string = isoDate(new Date())): { label: string; tone: DueTone } {
  const days = daysBetween(today, isoDay)
  if (days < 0) return { label: days === -1 ? 'Yesterday' : `${shortDate(isoDay)}, overdue`, tone: 'overdue' }
  if (days === 0) return { label: 'Today', tone: 'soon' }
  if (days === 1) return { label: 'Tomorrow', tone: 'soon' }
  if (days <= 3) return { label: `In ${days} days`, tone: 'soon' }
  return { label: shortDate(isoDay), tone: 'later' }
}

/** Days since applying, for applications still waiting on a reply; null otherwise. */
export function daysWaiting(app: Application, today: string = isoDate(new Date())): number | null {
  if (app.status !== 'applied' || !app.applied_on) return null
  return Math.max(0, daysBetween(app.applied_on, today))
}

/** Open applications with a dated next step that's overdue or within `withinDays`, soonest first. */
export function upcoming(apps: Application[], today: string = isoDate(new Date()), withinDays = 14): Application[] {
  return apps
    .filter((a) => a.next_step_on && !['rejected', 'withdrawn'].includes(a.status))
    .filter((a) => daysBetween(today, a.next_step_on!) <= withinDays)
    .sort((a, b) => a.next_step_on!.localeCompare(b.next_step_on!))
}

/** Case-insensitive match on company, role and notes, for the board's filter box. */
export function matches(app: Application, text: string): boolean {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean)
  const haystack = `${app.company} ${app.title} ${app.notes} ${app.next_step}`.toLowerCase()
  return words.every((w) => haystack.includes(w))
}

const CSV_COLUMNS: [string, (a: Application) => string][] = [
  ['Company', (a) => a.company],
  ['Role', (a) => a.title],
  ['Status', (a) => STATUS_LABEL[a.status]],
  ['Applied on', (a) => a.applied_on ?? ''],
  ['Next step', (a) => a.next_step],
  ['Next step date', (a) => a.next_step_on ?? ''],
  ['Link', (a) => a.url],
  ['Notes', (a) => a.notes],
  ['Last updated', (a) => a.updated_at.slice(0, 10)],
]

/** RFC 4180 CSV. Cells that a spreadsheet would run as a formula (=, +, -, @) are quoted with a leading '. */
export function toCsv(apps: Application[]): string {
  const cell = (value: string) => {
    const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
    return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
  }
  const rows = [CSV_COLUMNS.map(([name]) => name), ...apps.map((a) => CSV_COLUMNS.map(([, get]) => get(a)))]
  return rows.map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n'
}

/** Save the applications as a CSV file the user can open in Excel or Google Sheets. */
export function downloadCsv(apps: Application[], today: string = isoDate(new Date())) {
  const blob = new Blob(['\uFEFF' + toCsv(apps)], { type: 'text/csv;charset=utf-8' }) // BOM: Excel reads UTF-8
  const url = URL.createObjectURL(blob)
  const link = Object.assign(document.createElement('a'), { href: url, download: `internhub-applications-${today}.csv` })
  link.click()
  URL.revokeObjectURL(url)
}
