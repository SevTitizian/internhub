// Mirrors backend/app/schemas.py.

export type Country = 'US' | 'CA' | 'GB'

export interface Job {
  id: number
  source: string
  company: string
  domain: string
  title: string
  location: string
  country: Country
  countries: Country[]
  salary: string
  description: string
  url: string
  category: string
  bachelors: boolean
  sponsorship: string
  posted_at: string | null
  is_active: boolean
}

export interface JobPage {
  items: Job[]
  total: number
  page: number
  page_size: number
  updated_at: string | null
}

export type JobSort = 'relevance' | 'newest' | 'oldest' | 'company'

export interface JobQuery {
  q?: string
  country?: Country[]
  company?: string
  has_salary?: boolean
  posted_within_days?: number
  hide_tracked?: boolean
  sort?: JobSort
  page?: number
  page_size?: number
}

export interface User {
  id: number
  email: string
  created_at: string
}

export interface Token {
  access_token: string
  token_type: 'bearer'
}

export const STATUSES = ['saved', 'applied', 'oa', 'interview', 'offer', 'rejected', 'withdrawn'] as const
export type Status = (typeof STATUSES)[number]

export interface StatusEvent {
  from_status: Status | null
  to_status: Status
  changed_at: string
}

export interface Application {
  id: number
  job_id: number | null
  company: string
  title: string
  url: string
  domain: string
  status: Status
  notes: string
  applied_on: string | null
  next_step: string
  next_step_on: string | null
  created_at: string
  updated_at: string
  events: StatusEvent[]
}

export interface ApplicationCreate {
  job_id?: number
  company?: string
  title?: string
  url?: string
  status?: Status
  notes?: string
}

export type ApplicationUpdate = Partial<
  Pick<Application, 'company' | 'title' | 'url' | 'status' | 'notes' | 'applied_on' | 'next_step' | 'next_step_on'>
>

export interface WeekCount {
  week_start: string // Monday, YYYY-MM-DD
  count: number
}

export interface FunnelStage {
  stage: 'applied' | 'positive' | 'interview' | 'offer'
  label: string
  count: number
}

export interface Stats {
  tracked: number
  applied: number
  responded: number
  response_rate: number | null
  median_days_to_response: number | null
  offers: number
  by_status: Record<Status, number>
  weekly: WeekCount[]
  funnel: FunnelStage[]
}
