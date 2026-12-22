import { describe, expect, it } from 'vitest'

import { application } from '../test/utils'
import { daysWaiting, due, matches, toCsv, upcoming } from './board'

const TODAY = '2026-12-22'

describe('due', () => {
  it('names near dates and flags overdue ones', () => {
    expect(due('2026-12-22', TODAY)).toEqual({ label: 'Today', tone: 'soon' })
    expect(due('2026-12-23', TODAY)).toEqual({ label: 'Tomorrow', tone: 'soon' })
    expect(due('2026-12-25', TODAY)).toEqual({ label: 'In 3 days', tone: 'soon' })
    expect(due('2027-01-08', TODAY)).toEqual({ label: 'Jan 8', tone: 'later' })
    expect(due('2026-12-21', TODAY)).toEqual({ label: 'Yesterday', tone: 'overdue' })
    expect(due('2026-12-15', TODAY)).toEqual({ label: 'Dec 15, overdue', tone: 'overdue' })
  })

  it('counts days across a daylight-saving change', () => {
    expect(due('2027-03-15', '2027-03-12').label).toBe('In 3 days')
  })
})

describe('daysWaiting', () => {
  it('only counts applications still in Applied', () => {
    expect(daysWaiting(application({ status: 'applied', applied_on: '2026-12-01' }), TODAY)).toBe(21)
    expect(daysWaiting(application({ status: 'interview', applied_on: '2026-12-01' }), TODAY)).toBeNull()
    expect(daysWaiting(application({ status: 'applied', applied_on: null }), TODAY)).toBeNull()
  })
})

describe('upcoming', () => {
  it('lists open next steps due soon or overdue, soonest first', () => {
    const late = application({ next_step: 'OA', next_step_on: '2026-12-20' })
    const soon = application({ next_step: 'Interview', next_step_on: '2026-12-29' })
    const far = application({ next_step: 'Start', next_step_on: '2027-03-01' })
    const closed = application({ status: 'rejected', next_step_on: '2026-12-23' })
    expect(upcoming([soon, far, closed, late, application()], TODAY)).toEqual([late, soon])
  })
})

describe('matches', () => {
  it('needs every word, anywhere in the card', () => {
    const app = application({ company: 'Stripe', title: 'Backend Intern', notes: 'Referral from Kim' })
    expect(matches(app, 'stripe kim')).toBe(true)
    expect(matches(app, 'stripe frontend')).toBe(false)
    expect(matches(app, '  ')).toBe(true)
  })
})

describe('toCsv', () => {
  it('quotes commas, quotes and newlines, and defuses formulas', () => {
    const csv = toCsv([
      application({ company: 'Acme, Inc.', title: 'Intern "Core"', notes: 'line 1\nline 2', status: 'applied', applied_on: '2026-12-01', updated_at: '2026-12-02T10:00:00Z' }),
      application({ company: '=HYPERLINK("x")', title: 'Intern', updated_at: '2026-12-03T00:00:00Z' }),
    ])
    const lines = csv.split('\r\n')
    expect(lines[0]).toBe('Company,Role,Status,Applied on,Next step,Next step date,Link,Notes,Last updated')
    expect(csv).toContain('"Acme, Inc.","Intern ""Core""",Applied,2026-12-01,,,,"line 1\nline 2",2026-12-02')
    expect(csv).toContain(`"'=HYPERLINK(""x"")",Intern,Saved`)
  })
})
