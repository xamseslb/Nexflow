// Felles kundenotater og oppfølging for leadkort og kunderegister.
// refreshVersion/onChanged synkroniserer visningene etter lagring; demo er minnebasert.

import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
  type FormEvent,
} from 'react'
import { Check, Plus, StickyNote, Save } from 'lucide-react'
import { request } from '@/lib/api'
import type { Lead } from '@/lib/crmTypes'
import type { FollowUpTask } from './FollowUps'
import { Button } from './ui/button'
import { osloInputToIso } from './activity/dates'
import './customerDialogue.css'
import { SpecialistCustomer } from './SpecialistWork'

export type CustomerNote = { id: string; body: string; created_at: string }
export type DialogueProps = {
  openTask?: boolean
  projectId: string
  lead: Lead
  demo: boolean
  demoNotes: Record<string, CustomerNote[]>
  setDemoNotes: Dispatch<SetStateAction<Record<string, CustomerNote[]>>>
  demoTasks: FollowUpTask[]
  setDemoTasks: Dispatch<SetStateAction<FollowUpTask[]>>
  refreshVersion: number
  onChanged: () => void
}
type Page<T> = { items: T[]; has_more: boolean }
const date = (value: string) =>
  new Date(value).toLocaleString('nb-NO', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Europe/Oslo',
  })

// The caller keys this component by project and customer, including in the kept-alive directory.
export function CustomerDialogue(props: DialogueProps) {
  const { projectId, lead, demo, demoNotes, setDemoNotes, demoTasks, setDemoTasks } = props
  const [revision, setRevision] = useState(0)
  const [notesPage, setNotesPage] = useState(0)
  const [taskPage, setTaskPage] = useState(0)
  const [notes, setNotes] = useState<Page<CustomerNote>>()
  const [tasks, setTasks] = useState<Page<FollowUpTask>>()
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const taskDisclosure = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    if (props.openTask && taskDisclosure.current) {
      taskDisclosure.current.open = true
      taskDisclosure.current.querySelector('input')?.focus()
    }
  }, [props.openTask])
  const noteKey = useRef(crypto.randomUUID())
  const taskKey = useRef(crypto.randomUUID())
  const root = `/projects/${projectId}`
  // Lasting er knyttet til prosjekt, kunde og revisjon; avbrutte svar får ikke fylle et nytt kort.
  useEffect(() => {
    if (demo) return
    const controller = new AbortController()
    setLoadError('')
    setNotes(undefined)
    setTasks(undefined)
    Promise.all([
      request<Page<CustomerNote>>(`${root}/customers/${lead.id}/notes?offset=${notesPage * 20}`, {
        signal: controller.signal,
      }),
      request<Page<FollowUpTask>>(
        `${root}/follow-ups?lead_id=${lead.id}&status=open&offset=${taskPage * 50}`,
        { signal: controller.signal },
      ),
    ])
      .then(([n, t]) => {
        if (!controller.signal.aborted) {
          setNotes(n)
          setTasks(t)
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setLoadError(e.message)
      })
    return () => controller.abort()
  }, [root, lead.id, demo, revision, notesPage, taskPage, props.refreshVersion])
  const allNotes = demoNotes[lead.id] || []
  const allTasks = demoTasks
    .filter((t) => t.lead_id === lead.id && t.status === 'open')
    .sort((a, b) => a.due_at.localeCompare(b.due_at))
  const noteRows = demo ? allNotes.slice(notesPage * 20, notesPage * 20 + 20) : notes?.items
  const taskRows = demo ? allTasks.slice(taskPage * 50, taskPage * 50 + 50) : tasks?.items
  const moreNotes = demo ? allNotes.length > (notesPage + 1) * 20 : notes?.has_more
  const moreTasks = demo ? allTasks.length > (taskPage + 1) * 50 : tasks?.has_more
  // Samme nøkkel beholdes ved nettverksretry. Endret skjema eller vellykket lagring får ny nøkkel.
  async function save(event: FormEvent<HTMLFormElement>, kind: 'note' | 'task') {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget,
      fields = new FormData(form)
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (kind === 'note') {
        const body = String(fields.get('note') || '').trim()
        if (!body) throw new Error('Skriv et notat først.')
        if (demo)
          setDemoNotes((values) => ({
            ...values,
            [lead.id]: [
              { id: crypto.randomUUID(), body, created_at: new Date().toISOString() },
              ...(values[lead.id] || []),
            ],
          }))
        else
          await request(`${root}/customers/${lead.id}/notes`, {
            method: 'POST',
            body: JSON.stringify({ body, idempotency_key: noteKey.current }),
          })
        noteKey.current = crypto.randomUUID()
        setNotesPage(0)
        setNotice('Notatet er lagret på kunden.')
      } else {
        const title = String(fields.get('title') || '').trim()
        const due_at = osloInputToIso(String(fields.get('due') || ''))
        if (!title) throw new Error('Skriv hva som skal følges opp.')
        if (new Date(due_at) <= new Date()) throw new Error('Velg et fremtidig tidspunkt.')
        const body = { lead_id: lead.id, title, due_at, note: '', idempotency_key: taskKey.current }
        if (demo)
          setDemoTasks((values) => [
            ...values,
            {
              ...body,
              id: crypto.randomUUID(),
              assignee_id: 'demo-me',
              status: 'open',
              overdue: false,
            },
          ])
        else await request(`${root}/follow-ups`, { method: 'POST', body: JSON.stringify(body) })
        taskKey.current = crypto.randomUUID()
        setTaskPage(0)
        setNotice('Oppfølgingen er lagret i kalenderen og oppfølgingslisten.')
      }
      form.reset()
      setRevision((value) => value + 1)
      props.onChanged()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kunne ikke lagre.')
    } finally {
      setBusy(false)
    }
  }
  // Fullføring oppdaterer samme oppgave som kalenderen og oppfølgingslisten viser.
  async function complete(task: FollowUpTask) {
    if (busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (demo)
        setDemoTasks((values) =>
          values.map((value) =>
            value.id === task.id ? { ...value, status: 'done', overdue: false } : value,
          ),
        )
      else
        await request(`${root}/follow-ups/${task.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'done' }),
        })
      setTaskPage(0)
      setRevision((value) => value + 1)
      setNotice('Oppfølgingen er fullført.')
      props.onChanged()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kunne ikke fullføre oppfølgingen.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="customer-dialogue" aria-label="Notater og oppfølging">
      <SpecialistCustomer key={lead.id} projectId={projectId} demo={demo} lead={lead} />
      <div className="customer-dialogue-section">
        <h3>Neste oppfølging</h3>
        {lead.status === 'callback' && lead.callback_at && (
          <p>Ring tilbake · {date(lead.callback_at)}</p>
        )}
        {taskRows?.map((task) => (
          <article className="customer-dialogue-task" key={task.id}>
            <div>
              <strong>{task.title}</strong>
              <time>
                {date(task.due_at)}
                {new Date(task.due_at) < new Date() ? ' · Forfalt' : ''}
              </time>
              {task.note && <p>{task.note}</p>}
            </div>
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => complete(task)}
              aria-label={`Fullfør ${task.title}`}
            >
              <Check />
              Fullfør
            </Button>
          </article>
        ))}
        {taskRows?.length === 0 && !(lead.status === 'callback' && lead.callback_at) && (
          <p>Ingen oppfølging planlagt.</p>
        )}
        {(taskPage > 0 || moreTasks) && (
          <div className="customer-dialogue-paging">
            <Button
              variant="ghost"
              size="sm"
              disabled={taskPage === 0}
              onClick={() => setTaskPage((v) => v - 1)}
            >
              Tidligere oppgaver
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={!moreTasks}
              onClick={() => setTaskPage((v) => v + 1)}
            >
              Flere oppgaver
            </Button>
          </div>
        )}
        {lead.status !== 'declined' && (
          <details ref={taskDisclosure}>
            <summary>Ny oppfølging</summary>
            <form
              className="form-stack"
              onSubmit={(e) => save(e, 'task')}
              onChange={() => {
                taskKey.current = crypto.randomUUID()
              }}
            >
              <label>
                Hva skal gjøres?
                <input
                  name="title"
                  required
                  maxLength={200}
                  placeholder="F.eks. hente logo fra kunden"
                  disabled={busy}
                />
              </label>
              <label>
                Tidspunkt (norsk tid)
                <input name="due" type="datetime-local" required disabled={busy} />
              </label>
              <Button disabled={busy}>
                <Plus />
                Lagre oppfølging
              </Button>
            </form>
          </details>
        )}
      </div>
      <div className="customer-dialogue-section customer-notes-section">
        <h3 className="customer-notes-heading">
          <StickyNote size={18} aria-hidden="true" />
          Kundenotater
        </h3>
        <form
          className="customer-note-composer"
          onSubmit={(e) => save(e, 'note')}
          onChange={() => {
            noteKey.current = crypto.randomUUID()
          }}
        >
          <label className="customer-note-label">
            Nytt kundenotat
            <textarea
              name="note"
              rows={3}
              maxLength={4000}
              required
              disabled={busy}
              placeholder="Hva avtalte dere? Hva er viktig neste gang?"
            />
          </label>
          <div className="customer-note-toolbar">
            <span>Lagres på kunden</span>
            <Button size="sm" disabled={busy}>
              <Save size={16} aria-hidden="true" />
              Lagre notat
            </Button>
          </div>
        </form>
        {noteRows?.map((note) => (
          <article className="customer-dialogue-note" key={note.id}>
            <time>{date(note.created_at)}</time>
            {note.body.length > 220 ? (
              <details>
                <summary>{note.body.slice(0, 180)}…</summary>
                <p>{note.body}</p>
              </details>
            ) : (
              <p>{note.body}</p>
            )}
          </article>
        ))}
        {noteRows?.length === 0 && <p className="customer-notes-empty">Ingen kundenotater ennå.</p>}
        {(notesPage > 0 || moreNotes) && (
          <div className="customer-dialogue-paging">
            <Button
              size="sm"
              variant="ghost"
              disabled={notesPage === 0}
              onClick={() => setNotesPage((v) => v - 1)}
            >
              Nyere notater
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={!moreNotes}
              onClick={() => setNotesPage((v) => v + 1)}
            >
              Eldre notater
            </Button>
          </div>
        )}
      </div>
      {!demo && !notes && !loadError && <p role="status">Henter notater og oppfølging …</p>}
      {loadError && (
        <p role="alert">
          {loadError}{' '}
          <Button variant="ghost" size="sm" onClick={() => setRevision((v) => v + 1)}>
            Prøv igjen
          </Button>
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </section>
  )
}
