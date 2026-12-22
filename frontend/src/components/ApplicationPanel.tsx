import { useEffect, useState, type FormEvent } from 'react'

import { STATUSES, type Application, type ApplicationUpdate, type Status } from '../api/types'
import { statusChange, useDeleteApplication, useUpdateApplication } from '../lib/applications'
import { formatDate, timeAgo } from '../lib/format'
import { STATUS_DOT, STATUS_LABEL } from '../lib/status'

/** Side panel for one application. Also the keyboard- and screen-reader-friendly way to change status. */
export default function ApplicationPanel({ app, onClose }: { app: Application; onClose: () => void }) {
  const update = useUpdateApplication()
  const remove = useDeleteApplication()
  const [notes, setNotes] = useState(app.notes)
  const [url, setUrl] = useState(app.url)
  const [appliedOn, setAppliedOn] = useState(app.applied_on ?? '')
  const [nextStep, setNextStep] = useState(app.next_step)
  const [nextStepOn, setNextStepOn] = useState(app.next_step_on ?? '')

  // Follow the server's copy after a save or a status change (which can fill in the applied date),
  // resetting only the fields that changed there so other unsaved edits stay.
  const [synced, setSynced] = useState(app)
  if (synced !== app) {
    setSynced(app)
    if (app.notes !== synced.notes) setNotes(app.notes)
    if (app.url !== synced.url) setUrl(app.url)
    if (app.applied_on !== synced.applied_on) setAppliedOn(app.applied_on ?? '')
    if (app.next_step !== synced.next_step) setNextStep(app.next_step)
    if (app.next_step_on !== synced.next_step_on) setNextStepOn(app.next_step_on ?? '')
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const changes: ApplicationUpdate = {}
  if (notes !== app.notes) changes.notes = notes
  if (url.trim() !== app.url) changes.url = url.trim()
  if ((appliedOn || null) !== app.applied_on) changes.applied_on = appliedOn || null
  if (nextStep.trim() !== app.next_step) changes.next_step = nextStep.trim()
  if ((nextStepOn || null) !== app.next_step_on) changes.next_step_on = nextStepOn || null
  const dirty = Object.keys(changes).length > 0

  function save(e: FormEvent) {
    e.preventDefault()
    if (dirty) update.mutate({ id: app.id, changes })
  }


  const field = 'mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500'
  return (
    <div className="fixed inset-0 z-20 flex justify-end bg-slate-900/20" onClick={onClose}>
      <aside
        role="dialog"
        aria-label={`${app.title} at ${app.company}`}
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-md flex-col gap-5 overflow-y-auto bg-white p-6 shadow-xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm text-slate-500">{app.company}</p>
            <h2 className="text-lg font-semibold leading-snug">{app.title}</h2>
          </div>
          <button onClick={onClose} aria-label="Close" className="rounded-md p-1 text-slate-400 hover:bg-slate-100">
            ✕
          </button>
        </div>

        <label className="block text-sm font-medium">
          Status
          <select value={app.status} onChange={(e) => update.mutate({ id: app.id, changes: statusChange(app, e.target.value as Status) })} className={field}>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </label>

        <form onSubmit={save} className="space-y-4">
          <fieldset>
            <legend className="text-sm font-medium">Next step</legend>
            <div className="grid grid-cols-[minmax(0,1fr)_10.5rem] gap-2">
              <input
                value={nextStep}
                onChange={(e) => setNextStep(e.target.value)}
                maxLength={100}
                placeholder="OA due, recruiter call, final round…"
                aria-label="Next step"
                list="next-step-ideas"
                className={field}
              />
              <input
                type="date"
                value={nextStepOn}
                onChange={(e) => setNextStepOn(e.target.value)}
                aria-label="Next step date"
                className={field}
              />
            </div>
            <datalist id="next-step-ideas">
              {['OA due', 'Recruiter call', 'Technical interview', 'Final round', 'Offer deadline', 'Follow up'].map((idea) => (
                <option key={idea} value={idea} />
              ))}
            </datalist>
            {(nextStep || nextStepOn) && (
              <button
                type="button"
                onClick={() => {
                  setNextStep('')
                  setNextStepOn('')
                }}
                className="mt-1 text-xs text-slate-500 hover:text-slate-800"
              >
                Clear next step
              </button>
            )}
          </fieldset>
          <label className="block text-sm font-medium">
            Applied on
            <input type="date" value={appliedOn} onChange={(e) => setAppliedOn(e.target.value)} className={field} />
          </label>
          <label className="block text-sm font-medium">
            Posting link
            <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} className={field} />
          </label>
          <label className="block text-sm font-medium">
            Notes
            <textarea
              rows={6}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Recruiter, referral, questions they asked…"
              className={field}
            />
          </label>
          {update.isError && <p className="text-sm text-rose-600">Couldn’t save: {update.error.message}</p>}
          <button
            type="submit"
            disabled={!dirty || update.isPending}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-40"
          >
            Save changes
          </button>
        </form>

        <section>
          <h3 className="mb-2 text-sm font-medium">History</h3>
          <ol className="space-y-1.5 text-sm text-slate-600">
            {[...app.events].reverse().map((e) => (
              <li key={e.changed_at + e.to_status} className="flex items-center gap-2">
                <span className={`size-2 rounded-full ${STATUS_DOT[e.to_status]}`} />
                {STATUS_LABEL[e.to_status]}
                <span className="ml-auto text-xs text-slate-400" title={new Date(e.changed_at).toLocaleString()}>
                  {timeAgo(e.changed_at)}
                </span>
              </li>
            ))}
          </ol>
          {app.applied_on && <p className="mt-2 text-xs text-slate-500">Applied {formatDate(app.applied_on)}</p>}
        </section>

        <button
          onClick={() => {
            if (confirm(`Stop tracking ${app.title} at ${app.company}?`)) remove.mutate(app.id, { onSuccess: onClose })
          }}
          className="mt-auto self-start text-sm text-rose-600 hover:underline"
        >
          Delete application
        </button>
      </aside>
    </div>
  )
}
