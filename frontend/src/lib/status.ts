import type { Status } from '../api/types'

export const STATUS_LABEL: Record<Status, string> = {
  saved: 'Saved',
  applied: 'Applied',
  oa: 'Online assessment',
  interview: 'Interview',
  offer: 'Offer',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
}

export const STATUS_DOT: Record<Status, string> = {
  saved: 'bg-slate-400',
  applied: 'bg-sky-500',
  oa: 'bg-violet-500',
  interview: 'bg-amber-500',
  offer: 'bg-emerald-500',
  rejected: 'bg-rose-500',
  withdrawn: 'bg-slate-300',
}
