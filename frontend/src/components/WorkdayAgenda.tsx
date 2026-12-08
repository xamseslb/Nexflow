// Kalenderstatus bruker samme kildedata som kalenderen. Ingen egne avtaler eller nettleservarsler opprettes.
import { useEffect, useState } from 'react'
import { CalendarClock } from 'lucide-react'
import { request } from '@/lib/api'
import type { Lead } from '@/lib/crmTypes'
import { getDemoTeamMeetings, type TeamMeeting } from './TeamMeetings'
import type { FollowUpTask } from './FollowUps'
import { addDays, osloDay } from './activity/dates'
import { Dialog } from './ui/dialog'
import { Button } from './ui/button'
import './sales-workspace.css'

type Event = {
  id: string
  kind: string
  lead_id: string | null
  customer: string
  title: string
  starts_at: string
  ends_at: string
  status: string
}
type Schedule = { items: Event[]; truncated: boolean }
export function WorkdayAgenda({
  projectId,
  demo,
  leads,
  tasks,
  revision,
  onLead,
  onCalendar,
  onTeamMeetings,
}: {
  projectId: string
  demo: boolean
  leads: Lead[]
  tasks: FollowUpTask[]
  revision: number
  onLead: (id: string) => void
  onCalendar: () => void
  onTeamMeetings: () => void
}) {
  const [clock, setClock] = useState(Date.now())
  const [data, setData] = useState<Schedule>()
  const [error, setError] = useState('')
  const [open, setOpen] = useState(false)
  const day = osloDay(new Date(clock))
  const minute = Math.floor(clock / 60000)
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 15000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    if (demo) return
    const controller = new AbortController()
    setError('')
    Promise.all([
      request<Schedule>(
        `/projects/${projectId}/calendar?start=${day}&end=${addDays(day, 7)}&scope=mine`,
        { signal: controller.signal },
      ),
      request<{ items: TeamMeeting[]; has_more: boolean }>(`/projects/${projectId}/team-meetings`, {
        signal: controller.signal,
      }),
    ])
      .then(([value, team]) => {
        if (!controller.signal.aborted)
          setData({
            items: [
              ...value.items.filter((event) => event.kind !== 'meeting'),
              ...team.items.map(teamEvent),
            ],
            truncated: value.truncated || team.has_more,
          })
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setData(undefined)
          setError('Kalenderstatus kunne ikke hentes.')
        }
      })
    return () => controller.abort()
  }, [projectId, demo, day, minute, revision])
  const company = (id: string) => leads.find((l) => l.id === id)?.company || 'Kunde'
  const examples: Event[] = demo
    ? [
        ...leads
          .filter((l) => l.status === 'callback' && l.callback_at)
          .map((l) => ({
            id: `callback:${l.id}`,
            kind: 'callback',
            lead_id: l.id,
            customer: l.company,
            title: 'Oppringing',
            starts_at: l.callback_at!,
            ends_at: l.callback_at!,
            status: 'open',
          })),
        ...getDemoTeamMeetings(projectId).map(teamEvent),
        ...tasks
          .filter((t) => t.status === 'open')
          .map((t) => ({
            id: t.id,
            kind: 'task',
            lead_id: t.lead_id,
            customer: company(t.lead_id),
            title: t.title,
            starts_at: t.due_at,
            ends_at: t.due_at,
            status: 'open',
          })),
      ]
    : []
  const events = (demo ? examples : data?.items || [])
    .filter((e) => {
      const eventDay = osloDay(new Date(e.starts_at))
      return eventDay >= day && eventDay < addDays(day, 7)
    })
    .filter((e) => !['cancelled', 'done', 'completed'].includes(e.status))
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
  const nextMeeting = events.find((e) => e.kind === 'team-meeting' && Date.parse(e.ends_at) > clock)
  const meetingMinutes = nextMeeting
    ? Math.ceil((Date.parse(nextMeeting.starts_at) - clock) / 60000)
    : null
  const imminent = meetingMinutes !== null && meetingMinutes <= 60
  const followUps = events.filter(
    (e) => ['callback', 'task', 'order'].includes(e.kind) && osloDay(new Date(e.starts_at)) === day,
  )
  const nextCall = events.find((e) => e.kind === 'callback')
  const time = (value: string) =>
    new Date(value).toLocaleString('nb-NO', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Europe/Oslo',
    })
  const remaining = (value: string) => {
    const minutes = Math.ceil((Date.parse(value) - clock) / 60000)
    return minutes <= 0
      ? 'Tidspunktet er nådd'
      : minutes < 60
        ? `Om ${minutes} min`
        : `Om ${Math.floor(minutes / 60)} t ${minutes % 60} min`
  }
  return (
    <>
      <Button
        variant="outline"
        className={`agenda-trigger ${imminent ? 'agenda-imminent' : ''}`}
        aria-label="Dagens kalender"
        onClick={() => setOpen(true)}
      >
        <CalendarClock />
        {imminent && (
          <span>
            {meetingMinutes! <= 0 ? 'Teammøte pågår' : `Teammøte om ${meetingMinutes} min`}
          </span>
        )}
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Dagens kalender"
        description="Interne teammøter og kundeoppfølging · Norsk tid"
      >
        {error ? (
          <p role="alert">{error}</p>
        ) : !demo && !data ? (
          <p>Henter kalender …</p>
        ) : (
          <div className="agenda-content">
            {data?.truncated && !demo && (
              <p>Kalenderutvalget er begrenset. Åpne kalenderen for å avgrense perioden.</p>
            )}
            <section>
              <h3>Neste teammøte</h3>
              {nextMeeting ? (
                <>
                  <strong>{nextMeeting.title}</strong>
                  <p>
                    {time(nextMeeting.starts_at)} ·{' '}
                    {meetingMinutes! <= 0 ? 'Pågår' : remaining(nextMeeting.starts_at)}
                  </p>
                </>
              ) : (
                <p>Ingen teammøter de neste sju dagene.</p>
              )}
            </section>
            <section>
              <h3>{followUps.length} oppfølginger gjenstår i dag</h3>
              {nextCall ? (
                <p>
                  Neste oppringing: {nextCall.customer} · {remaining(nextCall.starts_at)}
                </p>
              ) : (
                <p>Ingen oppringing planlagt de neste sju dagene.</p>
              )}
              {followUps.map((e) => (
                <button
                  type="button"
                  key={e.id}
                  disabled={!e.lead_id}
                  onClick={() => {
                    setOpen(false)
                    if (e.lead_id) onLead(e.lead_id)
                  }}
                >
                  <span>
                    {e.customer}
                    <small>
                      {e.title} · {time(e.starts_at)}
                    </small>
                  </span>
                  <span>{remaining(e.starts_at)}</span>
                </button>
              ))}
            </section>
          </div>
        )}
        <Button
          variant="outline"
          onClick={() => {
            setOpen(false)
            onTeamMeetings()
          }}
        >
          Åpne teammøter
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            setOpen(false)
            onCalendar()
          }}
        >
          Åpne kalender
        </Button>
      </Dialog>
    </>
  )
}

function teamEvent(meeting: TeamMeeting): Event {
  return {
    id: `team:${meeting.id}`,
    kind: 'team-meeting',
    lead_id: null,
    customer: '',
    title: meeting.title,
    starts_at: meeting.starts_at,
    ends_at: meeting.ends_at,
    status: meeting.status,
  }
}
