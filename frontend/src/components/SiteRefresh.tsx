import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { RefreshCw } from 'lucide-react'
import { request } from '@/lib/api'
import type { Lead } from '@/lib/crmTypes'
import { orgOf } from '@/lib/competitors'
import { needsRefresh } from '@/lib/siteReview'
import './site-refresh.css'

type Result = { updated: boolean; enrichment: Lead['enrichment'] }
type Props = {
  lead: Lead
  demo: boolean
  enabled: boolean
  automatic: boolean
  onResult: (info: Lead['enrichment']) => void
  children: ReactNode
}
const Refresh = createContext<ReactNode>(null)
export function RefreshControl() {
  return useContext(Refresh)
}

// Keyed by project and lead. The briefing and customer card share one request.
export function SiteRefresh({ lead, demo, enabled, automatic, onResult, children }: Props) {
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const active = useRef<AbortController | null>(null)
  const attempted = useRef(false)
  const eligible =
    lead.kind === 'b2b' &&
    !lead.blocked &&
    !lead.review_required &&
    lead.last_decline_reason !== 'do_not_contact'
  const canCheck = eligible && (demo || /^\d{9}$/.test(orgOf(lead)))
  const run = useCallback(
    async (force: boolean) => {
      if (!enabled || !canCheck || active.current) return
      attempted.current = true
      if (demo) {
        setMessage('Demonstrasjon · viser eksempeldata uten å kontakte nettsiden.')
        return
      }
      const task = new AbortController()
      active.current = task
      const timeout = setTimeout(() => task.abort(), 35000)
      setBusy(true)
      setMessage('Henter nettsiden og sjekker kontakt og bestilling …')
      try {
        const result = await request<Result>(
          '/projects/' +
            lead.project_id +
            '/leads/' +
            lead.id +
            '/website-review' +
            (force ? '?force=true' : ''),
          {
            method: 'POST',
            signal: task.signal,
          },
        )
        if (active.current !== task) return
        onResult(result.enrichment)
        setMessage(
          result.updated
            ? 'Nettsidesjekken er oppdatert.'
            : 'Viser siste sjekk. Vent litt før du prøver på nytt.',
        )
      } catch (error) {
        if (active.current !== task) return
        const reason = task.signal.aborted
          ? 'Sjekken tok for lang tid.'
          : error instanceof Error && !(error instanceof TypeError)
            ? error.message
            : 'Fikk ikke kontakt med tjenesten.'
        setMessage(reason + ' Tidligere opplysninger er beholdt.')
      } finally {
        clearTimeout(timeout)
        if (active.current === task) {
          active.current = null
          setBusy(false)
        }
      }
    },
    [canCheck, demo, enabled, lead.project_id, lead.id, onResult],
  )
  useEffect(
    () => () => {
      active.current?.abort()
      active.current = null
    },
    [],
  )
  const due = needsRefresh(lead)
  useEffect(() => {
    if (!enabled || !canCheck || !automatic || demo || !due || attempted.current) return
    const timer = setTimeout(() => {
      if (!attempted.current) void run(false)
    }, 1500)
    return () => clearTimeout(timer)
  }, [canCheck, demo, enabled, automatic, due, run])
  const control = canCheck ? (
    <aside className="site-refresh">
      <button
        type="button"
        disabled={!enabled || busy}
        onClick={() => void run(true)}
        aria-busy={busy}
      >
        <RefreshCw size={15} /> {busy ? 'Analyserer …' : 'Analyser på nytt'}
      </button>
      <small role="status">{message}</small>
    </aside>
  ) : eligible ? (
    <small>Analysen krever et bekreftet organisasjonsnummer.</small>
  ) : null
  return <Refresh.Provider value={control}>{children}</Refresh.Provider>
}
