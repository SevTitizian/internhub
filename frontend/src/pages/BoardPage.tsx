import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import { useQuery } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'

import { api } from '../api/client'
import { STATUSES, type Application, type Status } from '../api/types'
import ApplicationPanel from '../components/ApplicationPanel'
import CompanyLogo from '../components/CompanyLogo'
import { statusChange, useCreateApplication, useUpdateApplication } from '../lib/applications'
import { daysWaiting, downloadCsv, due, matches, NO_REPLY_DAYS, upcoming, type DueTone } from '../lib/board'
import { timeAgo } from '../lib/format'
import { STATUS_DOT, STATUS_LABEL } from '../lib/status'
import { usePageTitle } from '../lib/usePageTitle'

const DUE_STYLE: Record<DueTone, string> = {
  overdue: 'bg-rose-50 text-rose-700',
  soon: 'bg-amber-50 text-amber-800',
  later: 'bg-slate-100 text-slate-600',
}

function NextStep({ app }: { app: Application }) {
  if (!app.next_step && !app.next_step_on) return null
  const when = app.next_step_on ? due(app.next_step_on) : null
  return (
    <p className={`mt-2 rounded px-1.5 py-1 text-xs leading-snug ${DUE_STYLE[when?.tone ?? 'later']}`}>
      {when && <span className="font-medium">{when.label} · </span>}
      {app.next_step || 'Next step'}
    </p>
  )
}

function CardFooter({ app }: { app: Application }) {
  const waiting = daysWaiting(app)
  if (waiting !== null && waiting >= NO_REPLY_DAYS) {
    return <p className="mt-1.5 text-xs text-amber-700">No reply in {Math.floor(waiting / 7)} weeks</p>
  }
  if (waiting !== null) {
    return <p className="mt-1.5 text-xs text-slate-400">Applied {waiting === 0 ? 'today' : waiting === 1 ? 'yesterday' : `${waiting} days ago`}</p>
  }
  return <p className="mt-1.5 text-xs text-slate-400">Updated {timeAgo(app.updated_at)}</p>
}

function CardBody({ app }: { app: Application }) {
  return (
    <>
      <div className="flex items-center gap-2">
        <CompanyLogo company={app.company} domain={app.domain} size="sm" />
        <p className="truncate text-xs text-slate-500">{app.company}</p>
      </div>
      <p className="mt-1 text-sm font-medium leading-snug">{app.title}</p>
      <NextStep app={app} />
      <CardFooter app={app} />
    </>
  )
}

function Card({ app, onOpen }: { app: Application; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: app.id })
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      onClick={onOpen}
      onKeyDown={(e) => {
        listeners?.onKeyDown?.(e)
        if (e.key === 'Enter' && !e.defaultPrevented) onOpen()
      }}
      aria-label={`${app.title} at ${app.company}, ${STATUS_LABEL[app.status]}`}
      className={`cursor-grab rounded-lg border border-slate-200 bg-white p-3 shadow-sm outline-none hover:border-slate-300 focus-visible:ring-2 focus-visible:ring-indigo-400 ${
        isDragging ? 'opacity-30' : ''
      }`}
    >
      <CardBody app={app} />
    </div>
  )
}

function Column({ status, apps, onOpen }: { status: Status; apps: Application[]; onOpen: (id: number) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: status })
  return (
    <section
      ref={setNodeRef}
      aria-label={STATUS_LABEL[status]}
      className={`flex min-w-40 flex-1 flex-col gap-2 rounded-xl p-2 transition-colors ${isOver ? 'bg-indigo-50' : 'bg-slate-100'}`}
    >
      <h2 className="flex items-center gap-2 px-1 py-1 text-sm font-medium text-slate-700">
        <span className={`size-2 rounded-full ${STATUS_DOT[status]}`} />
        {STATUS_LABEL[status]}
        <span className="ml-auto text-xs text-slate-400">{apps.length}</span>
      </h2>
      {apps.map((app) => (
        <Card key={app.id} app={app} onOpen={() => onOpen(app.id)} />
      ))}
    </section>
  )
}

function AddApplication() {
  const create = useCreateApplication()
  const [company, setCompany] = useState('')
  const [title, setTitle] = useState('')
  const [url, setUrl] = useState('')

  function submit(e: FormEvent) {
    e.preventDefault()
    create.mutate(
      { company, title, url },
      {
        onSuccess: () => {
          setCompany('')
          setTitle('')
          setUrl('')
        },
      },
    )
  }
  const input = 'rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm outline-none focus:border-indigo-500'
  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2" aria-label="Add an application">
      <input required placeholder="Company" aria-label="Company" value={company} onChange={(e) => setCompany(e.target.value)} className={input} />
      <input required placeholder="Role" aria-label="Role" value={title} onChange={(e) => setTitle(e.target.value)} className={input} />
      <input type="url" placeholder="Link (optional)" aria-label="Link" value={url} onChange={(e) => setUrl(e.target.value)} className={input} />
      <button disabled={create.isPending} className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50">
        Add
      </button>
      {create.isError && <span className="text-sm text-rose-600">{create.error.message}</span>}
    </form>
  )
}

export default function BoardPage() {
  usePageTitle('My applications')
  const applications = useQuery({ queryKey: ['applications'], queryFn: () => api.listApplications() })
  const update = useUpdateApplication()
  const [openId, setOpenId] = useState<number | null>(null)
  const [dragId, setDragId] = useState<number | null>(null)
  // A short drag threshold keeps a plain click opening the card instead of starting a drag.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor))

  const [filter, setFilter] = useState('')
  const allApps = applications.data ?? []
  const apps = filter.trim() ? allApps.filter((a) => matches(a, filter)) : allApps
  const comingUp = upcoming(allApps)
  const byId = new Map(allApps.map((a) => [a.id, a]))
  const open = openId !== null ? byId.get(openId) : undefined
  const dragging = dragId !== null ? byId.get(dragId) : undefined

  function onDragEnd({ active, over }: DragEndEvent) {
    setDragId(null)
    const app = byId.get(Number(active.id))
    const status = over?.id as Status | undefined
    if (app && status && status !== app.status) update.mutate({ id: app.id, changes: statusChange(app, status) })
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">My applications</h1>
          <p className="text-sm text-slate-500">
            Drag cards between columns, or open one to change its status and notes. Track postings from the{' '}
            <Link to="/" className="text-indigo-600 hover:underline">
              jobs list
            </Link>
            , or add one found elsewhere.
          </p>
        </div>
        <AddApplication />
      </div>

      {applications.isSuccess && allApps.length > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter by company, role or notes"
            aria-label="Filter applications"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm outline-none focus:border-indigo-500 sm:w-72"
          />
          <span className="text-sm text-slate-500" aria-live="polite">
            {filter.trim() ? `${apps.length} of ${allApps.length}` : `${allApps.length} tracked`}
          </span>
          <button
            onClick={() => downloadCsv(allApps)}
            className="ml-auto rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:border-slate-400"
          >
            Export CSV
          </button>
        </div>
      )}

      {comingUp.length > 0 && (
        <section aria-labelledby="coming-up" className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
          <h2 id="coming-up" className="mb-2 px-1 text-sm font-medium">
            Coming up
          </h2>
          <ul className="flex flex-wrap gap-2">
            {comingUp.map((a) => {
              const when = due(a.next_step_on!)
              return (
                <li key={a.id}>
                  <button
                    onClick={() => setOpenId(a.id)}
                    className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm hover:ring-1 hover:ring-slate-300 ${DUE_STYLE[when.tone]}`}
                  >
                    <span className="font-medium">{when.label}</span>
                    <span>
                      {a.next_step || 'Next step'} · {a.company}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {applications.isSuccess && allApps.length === 0 && (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-600">
          <p className="font-medium text-slate-900">Nothing tracked yet</p>
          <p className="mt-1">
            Press <span className="font-medium">Track</span> on any posting in the{' '}
            <Link to="/" className="text-indigo-600 hover:underline">
              jobs list
            </Link>
            , or add a job you found elsewhere above. It lands in Saved; drag it along as you hear back.
          </p>
        </div>
      )}

      {update.isError && <p className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">Couldn’t move that card: {update.error.message}</p>}
      {applications.isPending && <p className="text-sm text-slate-500">Loading…</p>}
      {applications.isError && <p className="text-sm text-rose-600">Couldn’t load applications: {applications.error.message}</p>}

      {applications.isSuccess && (
        <DndContext sensors={sensors} onDragStart={({ active }) => setDragId(Number(active.id))} onDragEnd={onDragEnd} onDragCancel={() => setDragId(null)}>
          <div className="flex gap-3 overflow-x-auto pb-4">
            {STATUSES.map((status) => (
              <Column key={status} status={status} apps={apps.filter((a) => a.status === status)} onOpen={setOpenId} />
            ))}
          </div>
          <DragOverlay>
            {dragging && (
              <div className="w-48 rotate-2 rounded-lg border border-slate-200 bg-white p-3 shadow-lg">
                <CardBody app={dragging} />
              </div>
            )}
          </DragOverlay>
        </DndContext>
      )}

      {open && <ApplicationPanel key={open.id} app={open} onClose={() => setOpenId(null)} />}
    </div>
  )
}
