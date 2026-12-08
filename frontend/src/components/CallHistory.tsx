// Viser tidligere registrerte samtaler for et lead i gjeldende prosjekt.
// Samtaleutfall lagres gjennom calls.py; dette er en lesevisning.

import { useEffect, useState } from 'react'
import { request } from '@/lib/api'
import { declineReasons } from './DeclineReason'
import { shortText } from '@/lib/leadBrief'

export type CallEntry = {
  id: string
  completed_at: string
  outcome: string
  decline_reason?: string | null
  talk_seconds?: number | null
  note: string
  can_flag?: boolean
}

const outcomes: Record<string, string> = {
  answered: 'Svar',
  no_answer: 'Ikke svar',
  callback: 'Ring tilbake',
  meeting: 'Møte',
  sale: 'Salg',
  declined: 'Ikke aktuell',
}

export const callOutcomeLabel = (outcome: string) => outcomes[outcome] || outcome

function Entry({ entry }: { entry: CallEntry }) {
  const preview = shortText(entry.note, 160)
  return (
    <div>
      <strong>{callOutcomeLabel(entry.outcome)}</strong>
      {' · '}
      <time dateTime={entry.completed_at}>
        {new Date(entry.completed_at).toLocaleString('nb-NO', {
          dateStyle: 'short',
          timeStyle: 'short',
        })}
      </time>
      {entry.talk_seconds != null && (
        <small>
          {' '}
          · {(entry.talk_seconds / 60).toLocaleString('nb-NO', { maximumFractionDigits: 1 })} min
          (manuell måling)
        </small>
      )}
      <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
        {preview || 'Ingen notater registrert.'}
      </p>
      {entry.decline_reason && (
        <p>
          Avslagsårsak:{' '}
          {declineReasons[entry.decline_reason as keyof typeof declineReasons] ||
            entry.decline_reason}
        </p>
      )}
      {preview && preview !== entry.note.replace(/\s+/g, ' ').trim() && (
        <details>
          <summary>Les hele notatet</summary>
          <p style={{ whiteSpace: 'pre-wrap' }}>{entry.note}</p>
        </details>
      )}
    </div>
  )
}

export function CallHistory({
  projectId,
  leadId,
  demoEntries,
  manager,
}: {
  projectId: string
  leadId: string
  demoEntries?: CallEntry[]
  manager: boolean
}) {
  const [entries, setEntries] = useState<CallEntry[] | null>(null)
  const [error, setError] = useState('')
  const demo = demoEntries !== undefined
  useEffect(() => {
    if (demo) return
    const controller = new AbortController()
    request<CallEntry[]>(`/projects/${projectId}/leads/${leadId}/call-history`, {
      signal: controller.signal,
    })
      .then((items) => {
        if (!controller.signal.aborted) setEntries(items)
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('Kunne ikke hente samtalehistorikken.')
      })
    return () => controller.abort()
  }, [demo, projectId, leadId])
  const history = demoEntries ?? entries
  if (history?.length === 0 && !error) return null
  return (
    <section className="lead-activity">
      <h3>
        {manager || history?.[0]?.can_flag === false ? 'Forrige samtale' : 'Din forrige samtale'}
      </h3>
      {error ? (
        <p role="alert">{error}</p>
      ) : !history ? (
        <p>Henter samtaler…</p>
      ) : history.length === 0 ? (
        <p>Ingen registrerte samtaler å vise.</p>
      ) : (
        <>
          <Entry entry={history[0]} />
          {history.length > 1 && (
            <details>
              <summary>Tidligere samtaler ({history.length - 1})</summary>
              {history.slice(1).map((entry) => (
                <Entry key={entry.id} entry={entry} />
              ))}
            </details>
          )}
        </>
      )}
    </section>
  )
}
