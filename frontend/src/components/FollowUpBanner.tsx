// Oppfølgingsmarkering bygger på registrert tilbakekalling/åpne oppgaver, aldri antatt kundebehov.
import { useEffect, useState } from 'react'
import { CalendarClock } from 'lucide-react'
import { request } from '@/lib/api'
import type { Lead } from '@/lib/crmTypes'
import type { FollowUpTask } from './FollowUps'
import './sales-workspace.css'
export function FollowUpBanner({
  projectId,
  lead,
  demo,
  tasks = [],
  revision = 0,
}: {
  projectId: string
  lead: Lead
  demo: boolean
  tasks?: FollowUpTask[]
  revision?: number
}) {
  const [remote, setRemote] = useState<FollowUpTask[]>([])
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    setRemote([])
    setFailed(false)
    if (demo) return
    const controller = new AbortController()
    request<{ items: FollowUpTask[] }>(
      `/projects/${projectId}/follow-ups?lead_id=${lead.id}&status=open`,
      { signal: controller.signal },
    )
      .then((data) => {
        if (!controller.signal.aborted) setRemote(data.items)
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true)
      })
    return () => controller.abort()
  }, [projectId, lead.id, demo, revision])
  const task = (demo ? tasks : remote)
    .filter((t) => t.lead_id === lead.id && t.status === 'open')
    .sort((a, b) => a.due_at.localeCompare(b.due_at))[0]
  const callback = lead.status === 'callback' ? lead.callback_at : null
  if (!callback && !task)
    return failed ? (
      <p role="status">Kunne ikke hente oppfølgingsstatus. Åpne kundekortet for å prøve igjen.</p>
    ) : null
  const due = callback || task!.due_at
  return (
    <aside className="followup-banner" aria-label="Oppfølgingskunde">
      <CalendarClock />
      <div>
        <strong>Oppfølging · {callback ? 'Avtalt oppringing' : task!.title}</strong>
        <p>
          {new Date(due).toLocaleString('nb-NO', {
            dateStyle: 'short',
            timeStyle: 'short',
            timeZone: 'Europe/Oslo',
          })}
        </p>
        <small>Les forrige samtale og kundenotatene før du ringer.</small>
      </div>
    </aside>
  )
}
