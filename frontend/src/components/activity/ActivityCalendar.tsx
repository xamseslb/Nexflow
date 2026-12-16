// Kalender for møter, tilbakekallinger og oppfølgingsoppgaver.
// Behold hendelsestypen ved navigasjon; et oppgavenavn gjør ikke oppgaven til et møte.

import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type FormEvent,
  type SetStateAction,
} from 'react'
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Plus,
  RefreshCw,
} from 'lucide-react'
import { request } from '@/lib/api'
import { customerMeetingsEnabled } from '@/lib/salesWorkflow'
import type { Lead, Meeting } from '@/lib/crmTypes'
import { commerceRequest, orderNumber, orderStatusLabels, type OrderPage } from '@/lib/commerce'
import type { FollowUpTask } from '@/components/FollowUps'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import {
  addDays,
  dateLabel,
  monthEnd,
  monthStart,
  osloDay,
  osloInputToIso,
  osloParts,
  periodRange,
  shiftMonth,
  timeLabel,
  weekStart,
} from './dates'
import './activity.css'

type CalendarEvent = {
  id: string
  kind: 'callback' | 'meeting' | 'task' | 'order'
  order_id?: string
  lead_id: string | null
  customer: string
  title: string
  starts_at: string
  ends_at: string
  status: string
  note: string
  can_complete: boolean
}
type CalendarResponse = {
  items: CalendarEvent[]
  truncated: boolean
  timezone: string
  scope: string
}
type CalendarView = 'month' | 'week' | 'day' | 'list'
const EMPTY_LEADS: Lead[] = []
const EMPTY_MEETINGS: Meeting[] = []
const EMPTY_TASKS: FollowUpTask[] = []
const kinds = {
  callback: 'Oppringing',
  meeting: 'Kundemøte',
  task: 'Oppfølging',
  order: 'Ordreoppfølging',
}
const views: { id: CalendarView; label: string }[] = [
  { id: 'month', label: 'Måned' },
  { id: 'week', label: 'Uke' },
  { id: 'day', label: 'Dag' },
  { id: 'list', label: 'Liste' },
]

export function ActivityCalendar({
  projectId,
  role,
  demo,
  onLead,
  leads = EMPTY_LEADS,
  meetings = EMPTY_MEETINGS,
  demoFollowUps = EMPTY_TASKS,
  setDemoFollowUps,
  onCreateMeeting,
  onOrders,
  refreshVersion = 0,
  onChanged,
}: {
  refreshVersion?: number
  onChanged?: () => void
  projectId: string
  role: string
  demo: boolean
  onLead: (id: string) => void
  userId?: string
  leads?: Lead[]
  meetings?: Meeting[]
  demoFollowUps?: FollowUpTask[]
  setDemoFollowUps?: Dispatch<SetStateAction<FollowUpTask[]>>
  onCreateMeeting?: () => void
  onOrders?: (orderId: string) => void
}) {
  const [day, setDay] = useState(osloDay)
  const [view, setView] = useState<CalendarView>('month')
  const [scope, setScope] = useState('mine')
  const [kind, setKind] = useState('all')
  const [data, setData] = useState<CalendarResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [selected, setSelected] = useState<CalendarEvent | null>(null)
  const [agendaDay, setAgendaDay] = useState<string | null>(null)
  const [editingTime, setEditingTime] = useState(false)
  const [creating, setCreating] = useState(false)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [demoTasks, setDemoTasks] = useState<CalendarEvent[]>([])
  const idempotency = useRef(crypto.randomUUID())
  const manager = ['leader', 'admin'].includes(role)
  const effectiveScope = manager ? scope : 'mine'
  const range =
    view === 'month'
      ? { start: weekStart(monthStart(day)), end: addDays(weekStart(monthEnd(day)), 6) }
      : periodRange(day, view === 'list' ? 'month' : view)

  useEffect(() => {
    setSelected(null)
    setCreating(false)
    setDemoTasks([])
  }, [projectId])
  useEffect(() => {
    const controller = new AbortController()
    setData(null)
    setLoading(true)
    setError('')
    if (demo) {
      const callbacks: CalendarEvent[] = leads
        .filter((lead) => lead.callback_at && lead.status === 'callback')
        .map((lead) => ({
          id: `callback:${lead.id}`,
          kind: 'callback',
          lead_id: lead.id,
          customer: lead.company,
          title: 'Ring tilbake',
          starts_at: lead.callback_at!,
          ends_at: new Date(new Date(lead.callback_at!).getTime() + 900000).toISOString(),
          status: 'open',
          note: '',
          can_complete: false,
        }))
      const result: CalendarResponse = {
        items: [
          ...callbacks,
          ...meetings.map(
            (meeting): CalendarEvent => ({
              id: `meeting:${meeting.id}`,
              kind: 'meeting',
              lead_id: meeting.lead_id,
              customer: leads.find((lead) => lead.id === meeting.lead_id)?.company || 'Kundemøte',
              title: 'Kundemøte',
              starts_at: meeting.starts_at,
              ends_at: meeting.ends_at,
              status: meeting.outcome,
              note: '',
              can_complete: false,
            }),
          ),
          ...demoFollowUps
            .filter(
              (task) =>
                task.status !== 'cancelled' &&
                leads.some((lead) => lead.id === task.lead_id) &&
                (effectiveScope === 'team' || task.assignee_id === 'demo-me'),
            )
            .map(
              (task): CalendarEvent => ({
                id: `task:${task.id}`,
                kind: 'task',
                lead_id: task.lead_id,
                customer: leads.find((lead) => lead.id === task.lead_id)?.company || 'Kunde',
                title: task.title,
                note: task.note,
                starts_at: task.due_at,
                ends_at: new Date(new Date(task.due_at).getTime() + 900000).toISOString(),
                status: task.status,
                can_complete: task.status === 'open',
              }),
            ),
          ...demoTasks,
        ],
        truncated: false,
        timezone: 'Europe/Oslo',
        scope: effectiveScope,
      }
      // Order due dates use the same demo store as the order list. Closing an
      // order or moving its deadline never leaves a second calendar task behind.
      void (async () => {
        let offset = 0
        while (true) {
          const page = await commerceRequest<OrderPage>(
            projectId,
            true,
            `/orders?limit=100&offset=${offset}`,
          )
          result.items.push(
            ...page.items
              .filter((order) => order.due_at && !['completed', 'cancelled'].includes(order.status))
              .map(
                (order): CalendarEvent => ({
                  id: `order:${order.id}`,
                  order_id: order.id,
                  kind: 'order',
                  lead_id: order.lead_id,
                  customer: order.customer.company || order.customer.contact,
                  title: `Følg opp ordre ${orderNumber(order)}`,
                  starts_at: order.due_at!,
                  ends_at: new Date(new Date(order.due_at!).getTime() + 900000).toISOString(),
                  status: order.status,
                  note: order.note,
                  can_complete: false,
                }),
              ),
          )
          offset += page.items.length
          if (!page.items.length || offset >= page.total) break
        }
        if (!controller.signal.aborted) setData(result)
      })()
        .catch((e) => {
          if (!controller.signal.aborted) setError(e.message)
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false)
        })
      return () => controller.abort()
    }
    const query = new URLSearchParams({ ...range, scope: effectiveScope })
    request<CalendarResponse>(`/projects/${projectId}/calendar?${query}`, {
      signal: controller.signal,
    })
      .then((result) => {
        if (!controller.signal.aborted) setData(result)
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [
    projectId,
    demo,
    range.start,
    range.end,
    effectiveScope,
    revision,
    refreshVersion,
    leads,
    demoTasks,
    meetings,
    demoFollowUps,
  ])

  const events = (data?.items || []).filter(
    (event) =>
      (customerMeetingsEnabled || event.kind !== 'meeting') &&
      (kind === 'all' || event.kind === kind),
  )
  const forDay = (date: string) =>
    events
      .filter(
        (event) =>
          osloDay(new Date(event.starts_at)) <= date &&
          osloDay(new Date(new Date(event.ends_at).getTime() - 1)) >= date,
      )
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
  const days: string[] = []
  for (let date = range.start; date <= range.end; date = addDays(date, 1)) days.push(date)
  const visibleCount = events.filter(
    (event) =>
      osloDay(new Date(event.starts_at)) <= range.end &&
      osloDay(new Date(event.ends_at)) >= range.start,
  ).length

  function move(step: number) {
    setDay(
      view === 'month' || view === 'list'
        ? shiftMonth(day, step)
        : addDays(day, step * (view === 'week' ? 7 : 1)),
    )
  }
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const form = new FormData(event.currentTarget)
    setSaving(true)
    setFormError('')
    try {
      const body = {
        lead_id: String(form.get('lead')),
        title: String(form.get('title')).trim(),
        note: String(form.get('note')).trim(),
        due_at: osloInputToIso(String(form.get('due'))),
        idempotency_key: idempotency.current,
      }
      if (new Date(body.due_at) <= new Date()) throw new Error('Velg et fremtidig tidspunkt')
      if (demo && setDemoFollowUps) {
        setDemoFollowUps((items) => [
          ...items,
          {
            ...body,
            id: crypto.randomUUID(),
            assignee_id: 'demo-me',
            status: 'open',
            overdue: false,
          },
        ])
      } else if (demo)
        setDemoTasks((old) => [
          ...old,
          {
            id: `task:${crypto.randomUUID()}`,
            kind: 'task',
            lead_id: body.lead_id,
            customer: leads.find((lead) => lead.id === body.lead_id)?.company || 'Kunde',
            title: body.title,
            note: body.note,
            starts_at: body.due_at,
            ends_at: new Date(new Date(body.due_at).getTime() + 900000).toISOString(),
            status: 'open',
            can_complete: true,
          },
        ])
      else
        await request(`/projects/${projectId}/follow-ups`, {
          method: 'POST',
          body: JSON.stringify(body),
        })
      idempotency.current = crypto.randomUUID()
      setCreating(false)
      setDay(osloDay(new Date(body.due_at)))
      setRevision((value) => value + 1)
      onChanged?.()
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Kunne ikke lagre oppfølgingen')
    } finally {
      setSaving(false)
    }
  }
  async function complete() {
    if (!selected || saving) return
    setSaving(true)
    setFormError('')
    try {
      if (demo && setDemoFollowUps) {
        setDemoFollowUps((items) =>
          items.map((item) =>
            item.id === selected.id.slice(5) ? { ...item, status: 'done', overdue: false } : item,
          ),
        )
      } else if (demo)
        setDemoTasks((items) =>
          items.map((item) =>
            item.id === selected.id ? { ...item, status: 'done', can_complete: false } : item,
          ),
        )
      else
        await request(`/projects/${projectId}/follow-ups/${selected.id.slice(5)}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'done' }),
        })
      setSelected(null)
      setRevision((value) => value + 1)
      onChanged?.()
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Kunne ikke fullføre oppfølgingen')
    } finally {
      setSaving(false)
    }
  }
  async function reschedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected || saving || selected.kind !== 'task') return
    setSaving(true)
    setFormError('')
    try {
      const due = osloInputToIso(String(new FormData(event.currentTarget).get('due')))
      if (Date.parse(due) <= Date.now()) throw new Error('Velg et fremtidig tidspunkt')
      if (demo) {
        setDemoFollowUps?.((tasks) =>
          tasks.map((task) =>
            task.id === selected.id.slice(5) ? { ...task, due_at: due, overdue: false } : task,
          ),
        )
        setDemoTasks((tasks) =>
          tasks.map((task) =>
            task.id === selected.id
              ? {
                  ...task,
                  starts_at: due,
                  ends_at: new Date(Date.parse(due) + 900000).toISOString(),
                }
              : task,
          ),
        )
      } else {
        await request(`/projects/${projectId}/follow-ups/${selected.id.slice(5)}`, {
          method: 'PATCH',
          body: JSON.stringify({ due_at: due }),
        })
      }
      setSelected(null)
      setEditingTime(false)
      setRevision((value) => value + 1)
      onChanged?.()
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Kunne ikke endre tidspunktet')
    } finally {
      setSaving(false)
    }
  }
  const eventButton = (event: CalendarEvent) => (
    <button
      key={event.id}
      className={`activity-event activity-event--${event.kind}${event.status === 'done' ? ' is-done' : ''}`}
      title={`${timeLabel(event.starts_at)} · ${event.title} · ${event.customer}`}
      onClick={() => {
        setFormError('')
        setAgendaDay(null)
        setEditingTime(false)
        setSelected(event)
      }}
    >
      <time>{timeLabel(event.starts_at)}</time>
      <span>{event.title}</span>
      <small>{event.customer}</small>
    </button>
  )

  return (
    <section className="activity-workspace" aria-label="Kalender">
      <div className="activity-heading">
        <div>
          <span className="activity-eyebrow">ARBEIDSDAGEN</span>
          <h2>Kalender</h2>
          <p>Oppringinger og oppfølgingsoppgaver samlet på ett sted.</p>
        </div>
        <div className="activity-actions">
          {customerMeetingsEnabled && onCreateMeeting && (
            <Button variant="outline" onClick={onCreateMeeting}>
              <CalendarDays />
              Book møte
            </Button>
          )}
          <Button
            onClick={() => {
              idempotency.current = crypto.randomUUID()
              setFormError('')
              setCreating(true)
            }}
          >
            <Plus />
            Ny oppfølging
          </Button>
        </div>
      </div>
      <div className="activity-toolbar">
        <div className="activity-date-controls">
          <button onClick={() => setDay(osloDay())}>I dag</button>
          <button aria-label="Forrige periode" onClick={() => move(-1)}>
            <ChevronLeft size={18} />
          </button>
          <button aria-label="Neste periode" onClick={() => move(1)}>
            <ChevronRight size={18} />
          </button>
          <h3>
            {view === 'month' || view === 'list'
              ? dateLabel(day, { month: 'long', year: 'numeric', day: undefined })
              : `${dateLabel(range.start)}${range.end !== range.start ? ` – ${dateLabel(range.end)}` : ''}`}
          </h3>
          <label className="activity-date-picker">
            <span className="sr-only">Velg dato</span>
            <input
              type="date"
              value={day}
              onChange={(event) => event.target.value && setDay(event.target.value)}
            />
          </label>
        </div>
        <button
          className="activity-refresh"
          aria-label="Oppdater kalender"
          disabled={loading}
          onClick={() => setRevision((value) => value + 1)}
        >
          <RefreshCw size={16} />
        </button>
      </div>
      <div className="activity-toolbar activity-toolbar--secondary">
        <div className="activity-tabs" role="group" aria-label="Kalendervisning">
          {views.map((item) => (
            <button key={item.id} aria-pressed={view === item.id} onClick={() => setView(item.id)}>
              {item.label}
            </button>
          ))}
        </div>
        <div className="activity-actions">
          {manager && (
            <label>
              <span className="sr-only">Kalenderomfang</span>
              <select value={scope} onChange={(e) => setScope(e.target.value)}>
                <option value="mine">Min kalender</option>
                <option value="team">Hele prosjektet</option>
              </select>
            </label>
          )}
          <label>
            <span className="sr-only">Avtaletype</span>
            <select value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="all">Alle avtaler</option>
              {Object.entries(kinds)
                .filter(([key]) => customerMeetingsEnabled || key !== 'meeting')
                .map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
            </select>
          </label>
        </div>
      </div>
      {demo && (
        <p className="activity-note">
          Demomodus. Oppfølginger bruker eksempeldata fra denne økten.
        </p>
      )}
      {error && (
        <div role="alert" className="activity-error">
          {error}
          <button onClick={() => setRevision((value) => value + 1)}>Prøv igjen</button>
        </div>
      )}
      {loading ? (
        <div className="activity-empty" role="status">
          Henter kalender …
        </div>
      ) : (
        !error && (
          <>
            {data?.truncated && (
              <p className="activity-note" role="status">
                Det finnes flere avtaler. Velg en kortere periode for å se alle.
              </p>
            )}
            {view === 'month' ? (
              <div className="activity-month-scroll">
                <div className="activity-month">
                  {['Man', 'Tir', 'Ons', 'Tor', 'Fre', 'Lør', 'Søn'].map((name) => (
                    <div className="activity-weekday" key={name}>
                      {name}
                    </div>
                  ))}
                  {days.map((date) => {
                    const items = forDay(date)
                    return (
                      <div
                        key={date}
                        className={`activity-day${date.slice(0, 7) !== day.slice(0, 7) ? ' is-outside' : ''}${date === osloDay() ? ' is-today' : ''}`}
                      >
                        <button
                          className="activity-day-number"
                          aria-label={`Vis ${dateLabel(date, { year: 'numeric' })}`}
                          onClick={() => {
                            setAgendaDay(date)
                          }}
                        >
                          {Number(date.slice(-2))}
                          {items.length > 0 && <span className="count-pill">{items.length}</span>}
                        </button>
                        {items.slice(0, 2).map(eventButton)}
                        {items.length > 2 && (
                          <button
                            className="activity-more"
                            onClick={() => {
                              setAgendaDay(date)
                            }}
                          >
                            Vis {items.length - 2} flere
                          </button>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            ) : (
              <div className={view === 'week' ? 'activity-week' : 'activity-agenda'}>
                {days
                  .filter((date) => view !== 'list' || forDay(date).length)
                  .map((date) => (
                    <section key={date} className={date === osloDay() ? 'is-today' : ''}>
                      <h3>
                        {dateLabel(date, { weekday: 'short' })}
                        {date === osloDay() && <small>I dag</small>}
                      </h3>
                      {forDay(date).length ? (
                        forDay(date).map(eventButton)
                      ) : (
                        <p className="activity-quiet">Ingen avtaler</p>
                      )}
                    </section>
                  ))}
                {view === 'list' && !visibleCount && (
                  <div className="activity-empty">
                    <CalendarDays />
                    <h3>Ingen avtaler i perioden</h3>
                    <p>Planlegg neste oppfølging, eller velg en annen måned.</p>
                  </div>
                )}
              </div>
            )}
            <footer className="activity-calendar-footer">
              <span>{visibleCount} avtaler · Norsk tid (Europe/Oslo)</span>
              <div>
                {Object.entries(kinds)
                  .filter(([key]) => customerMeetingsEnabled || key !== 'meeting')
                  .map(([key, label]) => (
                    <span key={key}>
                      <i className={`activity-dot activity-dot--${key}`} />
                      {label}
                    </span>
                  ))}
              </div>
            </footer>
          </>
        )
      )}
      <Dialog
        open={!!agendaDay}
        onOpenChange={(open) => !open && setAgendaDay(null)}
        title={agendaDay ? dateLabel(agendaDay, { year: 'numeric' }) : 'Dagens oppfølginger'}
        description="Velg en oppfølging for kundeopplysninger og endring av tidspunkt."
      >
        <div className="activity-agenda">
          {agendaDay && forDay(agendaDay).map(eventButton)}
          {agendaDay && !forDay(agendaDay).length && <p>Ingen oppfølginger denne dagen.</p>}
        </div>
      </Dialog>
      <Dialog
        open={!!selected}
        onOpenChange={(open) => !open && setSelected(null)}
        title={selected?.title || 'Avtale'}
        description={selected ? kinds[selected.kind] : ''}
      >
        {selected && (
          <div className="activity-detail">
            <h3>{selected.customer}</h3>
            <p>
              <Clock3 size={16} />
              {dateLabel(osloDay(new Date(selected.starts_at)), { year: 'numeric' })} ·{' '}
              {timeLabel(selected.starts_at)}–{timeLabel(selected.ends_at)} (Oslo)
            </p>
            {selected.note && <p className="activity-note-body">{selected.note}</p>}
            <p>
              Status:{' '}
              {selected.kind === 'order'
                ? orderStatusLabels[selected.status as keyof typeof orderStatusLabels]
                : selected.status === 'done'
                  ? 'Fullført'
                  : selected.status === 'open' || selected.status === 'booked'
                    ? 'Planlagt'
                    : selected.status}
            </p>
            {formError && (
              <p role="alert" className="activity-error">
                {formError}
              </p>
            )}
            <div className="activity-actions">
              {selected.can_complete && selected.kind === 'task' && (
                <Button
                  variant="outline"
                  disabled={saving}
                  onClick={() => setEditingTime(!editingTime)}
                >
                  Endre tidspunkt
                </Button>
              )}
              {selected.order_id && onOrders && (
                <Button
                  onClick={() => {
                    onOrders(selected.order_id!)
                    setSelected(null)
                  }}
                >
                  Åpne ordre
                </Button>
              )}
              {selected.lead_id && (
                <Button
                  variant="outline"
                  onClick={() => {
                    onLead(selected.lead_id!)
                    setSelected(null)
                  }}
                >
                  Åpne kundekort
                </Button>
              )}
              {selected.can_complete && (
                <Button disabled={saving} onClick={complete}>
                  <Check />
                  {saving ? 'Lagrer …' : 'Fullfør oppfølging'}
                </Button>
              )}
            </div>
            {editingTime && selected.kind === 'task' && (
              <form onSubmit={reschedule} className="activity-form">
                <label>
                  Nytt tidspunkt (norsk tid)
                  <input
                    name="due"
                    type="datetime-local"
                    required
                    defaultValue={osloParts(new Date(selected.starts_at))}
                  />
                </label>
                <Button type="submit" disabled={saving}>
                  {saving ? 'Lagrer …' : 'Lagre nytt tidspunkt'}
                </Button>
              </form>
            )}
          </div>
        )}
      </Dialog>
      <Dialog
        open={creating}
        onOpenChange={(open) => !saving && setCreating(open)}
        title="Ny oppfølging"
        description="Oppfølgingen legges i kalenderen din og under Oppfølging."
      >
        <form onSubmit={create} className="activity-form">
          <label>
            Kunde
            <select name="lead" required defaultValue="">
              <option value="" disabled>
                Velg kunde
              </option>
              {leads
                .filter((lead) => !['sold', 'declined'].includes(lead.status))
                .map((lead) => (
                  <option key={lead.id} value={lead.id}>
                    {lead.company || lead.contact}
                  </option>
                ))}
            </select>
          </label>
          {!leads.length && <p>Opprett en kunde i ringelisten før du planlegger oppfølging.</p>}
          <label>
            Tittel
            <input name="title" required maxLength={200} placeholder="Følg opp tilbud" />
          </label>
          <label>
            Dato og klokkeslett i Oslo
            <input name="due" type="datetime-local" required defaultValue={`${day}T10:00`} />
          </label>
          <label>
            Notat
            <textarea name="note" rows={3} maxLength={4000} placeholder="Hva skal følges opp?" />
          </label>
          {formError && (
            <p role="alert" className="activity-error">
              {formError}
            </p>
          )}
          <Button type="submit" disabled={saving || !leads.length}>
            {saving ? 'Lagrer …' : 'Lagre oppfølging'}
          </Button>
        </form>
      </Dialog>
    </section>
  )
}
