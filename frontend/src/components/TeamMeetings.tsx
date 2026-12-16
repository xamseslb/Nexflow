// Internal meetings are a separate resource; they never reserve or change a customer.
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { CalendarDays, Clock3, MapPin, Plus, RefreshCw } from 'lucide-react'
import { request } from '@/lib/api'
import { Button } from './ui/button'
import { Dialog } from './ui/dialog'
import { dateLabel, osloDay, osloInputToIso, osloParts, timeLabel } from './activity/dates'

export type TeamMeeting = {
  id: string
  title: string
  note: string
  location: string
  starts_at: string
  ends_at: string
  status: 'planned' | 'cancelled'
  version: number
}
type MeetingPage = { items: TeamMeeting[]; has_more: boolean }
// Only fictitious demonstration records are retained while switching demo pages.
const demoRecords = new Map<string, TeamMeeting[]>()
export const getDemoTeamMeetings = (projectId: string) => demoRecords.get(projectId) || []

export function TeamMeetings({
  projectId,
  demo,
  manager,
  onChanged,
}: {
  projectId: string
  demo: boolean
  manager: boolean
  onChanged?: () => void
}) {
  const [page, setPage] = useState<MeetingPage>({ items: [], has_more: false })
  const [history, setHistory] = useState(false)
  const [offset, setOffset] = useState(0)
  const [revision, setRevision] = useState(0)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [formError, setFormError] = useState('')
  const [editor, setEditor] = useState<TeamMeeting | 'new' | null>(null)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const lock = useRef(false)
  const idempotency = useRef(crypto.randomUUID())
  const root = `/projects/${projectId}/team-meetings`
  const editing = editor && editor !== 'new' ? editor : null

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError('')
    const result = demo
      ? Promise.resolve().then(() => {
          const rows = (demoRecords.get(projectId) || [])
            .filter(
              (row) =>
                history || (row.status === 'planned' && Date.parse(row.ends_at) >= Date.now()),
            )
            .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
          return { items: rows.slice(offset, offset + 50), has_more: rows.length > offset + 50 }
        })
      : request<MeetingPage>(`${root}?history=${history}&offset=${offset}`, {
          signal: controller.signal,
        })
    result
      .then((data) => {
        if (!controller.signal.aborted) setPage(data)
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [demo, projectId, root, history, offset, revision])

  function openEditor(row: TeamMeeting | 'new') {
    setFormError('')
    setConfirmCancel(false)
    idempotency.current = crypto.randomUUID()
    setEditor(row)
  }

  async function persist(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (lock.current || !manager) return
    const form = new FormData(event.currentTarget)
    setFormError('')
    try {
      const starts_at = osloInputToIso(String(form.get('start')))
      const ends_at = osloInputToIso(String(form.get('end')))
      const duration = Date.parse(ends_at) - Date.parse(starts_at)
      const cancelling =
        (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'cancel'
      const status = cancelling ? 'cancelled' : 'planned'
      if (!cancelling && Date.parse(starts_at) <= Date.now())
        throw new Error('Velg et fremtidig møtetidspunkt')
      if (duration <= 0 || duration > 86400000)
        throw new Error('Møtet må vare mer enn null og høyst 24 timer')
      const body = {
        title: String(form.get('title')).trim(),
        note: String(form.get('note')).trim(),
        location: String(form.get('location')).trim(),
        starts_at,
        ends_at,
      }
      if (!body.title) throw new Error('Skriv en tittel')
      lock.current = true
      setBusy(true)
      if (demo) {
        const saved: TeamMeeting = {
          ...body,
          id: editing?.id || crypto.randomUUID(),
          status,
          version: (editing?.version || 0) + 1,
        }
        const rows = demoRecords.get(projectId) || []
        demoRecords.set(
          projectId,
          editing ? rows.map((row) => (row.id === editing.id ? saved : row)) : [...rows, saved],
        )
      } else {
        await request<TeamMeeting>(`${root}${editing ? '/' + editing.id : ''}`, {
          method: editing ? 'PATCH' : 'POST',
          body: JSON.stringify({
            ...body,
            ...(editing
              ? { expected_version: editing.version, status }
              : { idempotency_key: idempotency.current }),
          }),
        })
      }
      setEditor(null)
      setOffset(0)
      setRevision((value) => value + 1)
      onChanged?.()
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Kunne ikke lagre teammøtet')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  return (
    <section className="activity-workspace" aria-label="Interne teammøter">
      <div className="activity-heading">
        <div>
          <h2>Samle teamet</h2>
          <p>Interne møter for prosjektets medarbeidere. Kundesalget foregår på telefon.</p>
        </div>
        {manager && (
          <Button onClick={() => openEditor('new')}>
            <Plus /> Nytt teammøte
          </Button>
        )}
      </div>
      <div className="activity-toolbar">
        <label>
          <input
            type="checkbox"
            checked={history}
            onChange={(e) => {
              setHistory(e.target.checked)
              setOffset(0)
            }}
          />{' '}
          Vis tidligere og avlyste møter
        </label>
        <Button
          variant="outline"
          aria-label="Oppdater teammøter"
          disabled={loading}
          onClick={() => setRevision((n) => n + 1)}
        >
          <RefreshCw />
        </Button>
      </div>
      {demo && <p className="activity-note">Demomøter lagres bare i denne nettleserøkten.</p>}
      {error ? (
        <p role="alert" className="form-error">
          {error}
        </p>
      ) : loading ? (
        <p role="status">Henter teammøter …</p>
      ) : (
        <div className="meeting-grid">
          {page.items.map((row) => (
            <article className="panel meeting-card" key={row.id}>
              <div className="panel-heading">
                <CalendarDays />
                <span className="badge">
                  {row.status === 'cancelled'
                    ? 'Avlyst'
                    : Date.parse(row.ends_at) < Date.now()
                      ? 'Tidligere møte'
                      : 'Planlagt'}
                </span>
              </div>
              <h3>{row.title}</h3>
              <p>
                <Clock3 size={16} />{' '}
                {dateLabel(osloDay(new Date(row.starts_at)), { year: 'numeric' })} ·{' '}
                {timeLabel(row.starts_at)}–{timeLabel(row.ends_at)} (norsk tid)
              </p>
              {row.location && (
                <p>
                  <MapPin size={16} /> {row.location}
                </p>
              )}
              {row.note && <p className="activity-note-body">{row.note}</p>}
              {manager && row.status === 'planned' && (
                <Button variant="outline" onClick={() => openEditor(row)}>
                  Rediger teammøte
                </Button>
              )}
            </article>
          ))}
          {!page.items.length && (
            <div className="activity-empty">
              <CalendarDays />
              <h3>Ingen teammøter i utvalget</h3>
              <p>
                {manager
                  ? 'Opprett et internt møte for teamet.'
                  : 'Teammøter som lederen oppretter, vises her.'}
              </p>
            </div>
          )}
        </div>
      )}
      {(offset > 0 || page.has_more) && (
        <div className="activity-actions">
          <Button
            variant="outline"
            disabled={loading || offset === 0}
            onClick={() => setOffset((n) => Math.max(0, n - 50))}
          >
            Forrige side
          </Button>
          <Button
            variant="outline"
            disabled={loading || !page.has_more}
            onClick={() => setOffset((n) => n + 50)}
          >
            Neste side
          </Button>
        </div>
      )}
      <Dialog
        open={!!editor}
        onOpenChange={(open) => !open && !busy && setEditor(null)}
        title={editing ? 'Rediger teammøte' : 'Nytt teammøte'}
        description="Synlig for prosjektets medarbeidere. Ingen e-post eller ekstern kalenderinvitasjon sendes."
      >
        <form
          className="activity-form"
          onSubmit={persist}
          key={editor === 'new' ? 'new' : editor?.id}
        >
          <label>
            Tittel
            <input name="title" required maxLength={160} defaultValue={editing?.title} />
          </label>
          <label>
            Start (norsk tid)
            <input
              name="start"
              type="datetime-local"
              required
              defaultValue={editing ? osloParts(new Date(editing.starts_at)) : ''}
            />
          </label>
          <label>
            Slutt (norsk tid)
            <input
              name="end"
              type="datetime-local"
              required
              defaultValue={editing ? osloParts(new Date(editing.ends_at)) : ''}
            />
          </label>
          <label>
            Sted eller møtelenke
            <input name="location" maxLength={300} defaultValue={editing?.location} />
          </label>
          <label>
            Agenda
            <textarea name="note" rows={3} maxLength={4000} defaultValue={editing?.note} />
          </label>
          {formError && (
            <p role="alert" className="form-error">
              {formError}
            </p>
          )}
          <Button type="submit" disabled={busy}>
            {busy ? 'Lagrer …' : 'Lagre teammøte'}
          </Button>
          {editing &&
            (confirmCancel ? (
              <Button
                key="confirm-cancel"
                type="submit"
                value="cancel"
                variant="outline"
                disabled={busy}
              >
                Bekreft avlysning
              </Button>
            ) : (
              <Button
                key="request-cancel"
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={(event) => {
                  event.preventDefault()
                  setConfirmCancel(true)
                }}
              >
                Avlys teammøte
              </Button>
            ))}
        </form>
      </Dialog>
    </section>
  )
}
