import { RefreshControl } from '../SiteRefresh'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  ChevronDown,
  Globe,
  Monitor,
  Package,
  ScanSearch,
  Smartphone,
  Users,
} from 'lucide-react'
import type { Lead } from '@/lib/crmTypes'
import { peers, ranked } from '@/lib/competitors'
import { prepare, serviceFor, talkingPoint, topics, type Topic } from '@/lib/salesBrief'
import { request } from '@/lib/api'
import { exampleMarket } from '../Competitors'
import type { CallQuote } from './useCallQuote'
import './call-brief.css'

type Props = {
  lead: Lead
  demo: boolean
  records: Lead[]
  quote: CallQuote
  locked: boolean
  canApply: boolean
  apply: (opening: string, follow: string) => void
}
export function CallBrief({ lead, demo, records, quote, locked, canApply, apply }: Props) {
  const [open, setOpen] = useState(false)
  const [minute, setMinute] = useState(() => Date.now())
  const [choice, setChoice] = useState<Topic>()
  const [origin, setOrigin] = useState('')
  const [pending, setPending] = useState(false)
  const [problem, setProblem] = useState(false)
  const controller = useRef<AbortController | null>(null)
  const report = useMemo(() => {
    const rows = peers(lead, records, demo ? exampleMarket(lead).rows : [])
    return prepare(
      lead,
      [...ranked(rows, true, false), ...ranked(rows, false, false)],
      demo,
      minute,
    )
  }, [lead, demo, records, minute])
  const topic = choice ?? report.suggested
  const point = talkingPoint(lead, report.signals, topic)
  const recommendation = serviceFor(quote.catalog.data ?? [], point.need, quote.answers)
  const external = !demo && import.meta.env.VITE_ENABLE_BRIEF_AI === 'true'
  useEffect(() => {
    if (!open) return
    const timer = setInterval(() => setMinute(Date.now()), 60000)
    return () => {
      clearInterval(timer)
      controller.current?.abort()
    }
  }, [open])
  async function prioritize() {
    if (pending || !external) return
    const current = new AbortController()
    controller.current = current
    const timeout = setTimeout(() => current.abort(), 8500)
    setPending(true)
    setProblem(false)
    try {
      const result = await request<{ topic: Topic; provider: 'openai' | 'claude' }>(
        '/projects/' + lead.project_id + '/leads/' + lead.id + '/brief-angle',
        { method: 'POST', signal: current.signal, body: JSON.stringify(report.signals) },
      )
      if (!Object.hasOwn(topics, result.topic) || !['openai', 'claude'].includes(result.provider))
        throw Error()
      if (!current.signal.aborted) {
        setChoice(result.topic)
        setOrigin(result.provider === 'openai' ? 'OpenAI' : 'Claude')
      }
    } catch {
      setProblem(true)
      setChoice(undefined)
      setOrigin('')
    } finally {
      clearTimeout(timeout)
      setPending(false)
    }
  }
  return (
    <section aria-label="Før du ringer" className="call-brief">
      <button
        className="brief-toggle"
        type="button"
        onClick={() => {
          setMinute(Date.now())
          setOpen(!open)
        }}
        aria-expanded={open}
      >
        <span className="brief-logo">
          <ScanSearch size={19} />
        </span>
        <strong>Før du ringer</strong>
        <span className="brief-lead">{point.title}</span>
        <ChevronDown size={17} />
      </button>
      {open && (
        <div className="brief-content">
          <div className="brief-facts">
            <header>
              <strong>Grunnlag</strong>
              <small>{report.source}</small>
            </header>
            <RefreshControl />
            <div>
              <Smartphone />
              <span>
                <b>Mobil</b>
                {report.mobile}
              </span>
            </div>
            <div>
              <Monitor />
              <span>
                <b>PC</b>
                {report.desktop}
              </span>
            </div>
            <div>
              <Globe />
              <span>
                <b>Nettside</b>
                {report.web}
              </span>
            </div>
            <div>
              <Users />
              <span>
                <b>Bransjetreff i prosjektet</b>
                {report.comparison}
              </span>
            </div>
            <small>
              «Ikke sett» gjelder de sjekkede sidene. Se flere treff under Konkurrenter.
            </small>
          </div>
          <div className="brief-pitch">
            <header>
              <strong>{lead.company}</strong>
              <small>{origin ? 'Prioritert av ' + origin : 'Lokal analyse · uten AI'}</small>
            </header>
            <div className="brief-topics">
              {(Object.keys(topics) as Topic[]).map((key) => (
                <button
                  type="button"
                  aria-pressed={key === topic}
                  disabled={pending}
                  key={key}
                  onClick={() => {
                    setChoice(key)
                    setOrigin('')
                    setProblem(false)
                  }}
                >
                  {topics[key]}
                </button>
              ))}
            </div>
            <blockquote>«{point.opening}»</blockquote>
            <p>
              <b>Spør videre</b> {point.follow}
            </p>
            <div className="brief-actions">
              <button
                type="button"
                className="brief-action"
                disabled={!canApply || pending}
                onClick={() => {
                  apply(point.opening, point.follow)
                  setOpen(false)
                }}
              >
                Bruk åpningen <ArrowRight size={15} />
              </button>
              {external && (
                <button type="button" disabled={pending || locked} onClick={prioritize}>
                  {pending ? 'Vurderer …' : 'La AI velge tema'}
                </button>
              )}
            </div>
            {!canApply && <small>Gå tilbake til starten av manuset for å endre åpningen.</small>}
            {problem && <small role="status">AI er utilgjengelig. Viser lokalt forslag.</small>}
            <div className="brief-service">
              <Package size={17} />
              <div>
                <small>
                  {quote.answers.length
                    ? 'Basert på bekreftede behov'
                    : 'Mulig tjeneste · avklar behovet først'}
                </small>
                {quote.catalog.error ? (
                  <p>Katalogen er utilgjengelig.</p>
                ) : !quote.catalog.data ? (
                  <p>Henter katalog …</p>
                ) : recommendation ? (
                  <>
                    <strong>{recommendation.product.name}</strong>
                    <small>{recommendation.reason}</small>
                  </>
                ) : (
                  <p>Ingen tydelige treff. Avklar innholdet med leder.</p>
                )}
              </div>
              {recommendation?.product.is_package && !quote.selected && (
                <button
                  type="button"
                  disabled={locked}
                  onClick={() => quote.choose(recommendation.product.id)}
                >
                  Velg i hurtigpris
                </button>
              )}
              {quote.selected && <small>Valgt i hurtigpris · {quote.product?.name}</small>}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
