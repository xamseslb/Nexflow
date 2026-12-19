import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  Globe,
  MapPin,
  Radar,
  RefreshCw,
  Smartphone,
  Monitor,
  Users,
  X,
} from 'lucide-react'
import type { Lead } from '@/lib/crmTypes'
import {
  angles,
  businessPhone,
  evidence,
  guidance,
  market,
  matchReason,
  peers,
  ranked,
  registryLink,
  type Angle,
  type Market,
  type Peer,
} from '@/lib/competitors'
import { assessment, type View } from '@/lib/siteReview'
import { Preview } from './WebsiteReview'
import './competitors.css'

export type ComparisonProps = {
  records: Lead[]
  queueName?: string
  addProspect: (peer: Peer, phone: string, queue: boolean) => Promise<string>
  inspectCustomer: (lead: Lead) => void
}

type Props = ComparisonProps & {
  lead: Lead
  demo: boolean
  disabled: boolean
  inCall: boolean
  opening: string
  useOpening: (text: string) => void
  canUse: boolean
}

// These fixtures stay inside the demonstration. No registry lookups or real numbers.
export function exampleMarket(lead: Lead): Market {
  if (lead.id !== '1')
    return { rows: [], warning: 'Eksempel på sammenligning ligger hos Fjord & Form.' }
  const example: Lead = {
    ...lead,
    id: 'demo-studio',
    company: 'Studio Bjørk',
    contact: '',
    enrichment: {
      source: 'Eksempeldata',
      website_status: 'ok',
      website_review: {
        version: 1,
        pages: 1,
        partial: false,
        booking: false,
        phone: true,
        email: true,
        form: true,
        viewport: true,
        layout: {
          mobile: { small: false, overflow: false, contact: true },
          desktop: { small: false, overflow: false, contact: true },
        },
      },
    },
  }
  return {
    area: 'Bergen',
    rows: [
      'Studio Bjørk',
      'Vik Arkitektur',
      'Byrom Studio',
      'Nordlinje',
      'Formverk',
      'Storbygruppen',
    ].map((company, i) => ({
      company,
      industry: lead.industry,
      org: '',
      city: ['Bergen', 'Bergen', 'Bergen', 'Oslo', 'Trondheim', 'Oslo'][i],
      local: i < 3,
      employees: [18, 9, 6, 34, 29, 475][i],
      demo: true,
      record: i ? undefined : example,
    })),
  }
}

export function Competitors(props: Props) {
  const { lead, demo, records, opening, useOpening } = props
  const [open, setOpen] = useState(false)
  const [result, setResult] = useState<Market>()
  const [area, setArea] = useState<'local' | 'national' | 'large'>('local')
  const [newOnly, setNewOnly] = useState(false)
  const [selected, setSelected] = useState('')
  const [retry, setRetry] = useState(0)
  const [saving, setSaving] = useState(false)
  const [receipt, setReceipt] = useState('')
  const detail = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [saved, setSaved] = useState<Record<string, string>>({})
  useEffect(() => {
    if (!open || result) return
    if (demo) {
      setResult(exampleMarket(lead))
      return
    }
    const controller = new AbortController()
    let current = true
    const timer = setTimeout(() => controller.abort(), 9000)
    market(lead, controller.signal)
      .then((data) => {
        if (current) setResult(data)
      })
      .catch(() => {
        if (current)
          setResult({
            rows: [],
            warning: 'Fikk ikke hentet registertreff. Viser treff fra prosjektet.',
          })
      })
      .finally(() => clearTimeout(timer))
    return () => {
      current = false
      clearTimeout(timer)
      controller.abort()
    }
  }, [open, result, lead, demo, retry])
  const matches = useMemo(
    () => (open ? peers(lead, records, result?.rows ?? []) : []),
    [open, lead, records, result],
  )
  const localRows = ranked(matches, true, newOnly)
  const nationalRows = ranked(matches, false, newOnly)
  const largeRows = ranked(matches, false, newOnly, true)
  const rows = area === 'local' ? localRows : area === 'national' ? nationalRows : largeRows
  const id = (p: Peer) => p.org || p.company
  const peer = rows.find((p) => id(p) === selected) ?? rows[0]
  function close() {
    setOpen(false)
    trigger.current?.focus()
  }
  return (
    <section className="peers" aria-label="Konkurrentanalyse">
      <button
        ref={trigger}
        className="peers-trigger"
        aria-expanded={open}
        type="button"
        onClick={() => setOpen(!open)}
      >
        <span className="peers-icon">
          <Radar size={19} />
        </span>
        <strong>Konkurrenter</strong>
        <span className="peers-context">
          {opening ? 'Åpning valgt' : lead.city || 'Sammenlign bedrifter'}
        </span>
        <ChevronDown size={17} />
      </button>
      {open && (
        <div className="peers-body">
          <header>
            <div>
              <strong>{lead.company}</strong>
              <p>
                {lead.industry || 'Bransje ikke oppgitt'}
                {result?.code ? ' · ' + result.code : ''}
              </p>
            </div>
            <button
              type="button"
              className="peers-new"
              aria-pressed={newOnly}
              disabled={saving}
              onClick={() => {
                setNewOnly(!newOnly)
                setSelected('')
              }}
            >
              <Users size={15} />
              {newOnly ? 'Vis alle treff' : 'Finn lignende kunder'}
            </button>
          </header>
          {!result && <p role="status">Henter bedrifter fra Enhetsregisteret …</p>}
          {result?.warning && (
            <p className="peers-notice" role="status">
              {result.warning}{' '}
              {!demo && (
                <button
                  type="button"
                  onClick={() => {
                    setResult(undefined)
                    setRetry((v) => v + 1)
                  }}
                >
                  <RefreshCw size={13} /> Prøv igjen
                </button>
              )}
            </p>
          )}
          {receipt && (
            <p role="status" className="peers-notice">
              {receipt}
            </p>
          )}
          <div className="peers-grid">
            <div className="peers-list">
              <div className="peers-switch">
                <button
                  type="button"
                  disabled={saving}
                  aria-pressed={area === 'local'}
                  onClick={() => {
                    setArea('local')
                    setSelected('')
                  }}
                >
                  <MapPin size={14} />
                  Lokalt ({localRows.length})
                </button>
                <button
                  type="button"
                  disabled={saving}
                  aria-pressed={area === 'national'}
                  onClick={() => {
                    setArea('national')
                    setSelected('')
                  }}
                >
                  <Globe size={14} />
                  Ellers i Norge ({nationalRows.length})
                </button>
                <button
                  type="button"
                  disabled={saving}
                  aria-pressed={area === 'large'}
                  onClick={() => {
                    setArea('large')
                    setSelected('')
                  }}
                >
                  <Users size={14} />
                  Store aktører ({largeRows.length})
                </button>
              </div>
              <p>
                {area === 'large'
                  ? 'Større bedrifter i bransjen · til inspirasjon'
                  : (area === 'local' ? 'Samme kommune eller poststed' : 'Andre steder i Norge') +
                    ' · rangert etter størrelse og tjenestetreff'}
              </p>
              {rows.map((p) => (
                <button
                  type="button"
                  className="peer-row"
                  key={id(p)}
                  disabled={saving}
                  aria-pressed={p === peer}
                  onClick={() => {
                    setSelected(id(p))
                    if ((trigger.current?.clientWidth ?? 0) <= 740)
                      requestAnimationFrame(() =>
                        detail.current?.scrollIntoView({ block: 'start' }),
                      )
                  }}
                >
                  <span>
                    <strong>{p.company}</strong>
                    <small>
                      {p.city || 'Ukjent sted'}
                      {p.employees !== undefined ? ' · ' + p.employees + ' ansatte' : ''}
                      {p.demo && p.record?.id === 'demo-studio'
                        ? ' · Eksempel'
                        : p.record
                          ? ' · I CRM'
                          : ''}
                    </small>
                    {matchReason(p) && <small>{matchReason(p)}</small>}
                  </span>
                  {p === peer ? <Check size={16} /> : <ArrowRight size={15} />}
                </button>
              ))}
              {result && !peer && (
                <p role="status">
                  {newOnly
                    ? 'Ingen nye treff i dette utvalget.'
                    : 'Ingen sikre bransjetreff i dette utvalget.'}{' '}
                  {(area === 'local' ? nationalRows : localRows).length > 0 && (
                    <button
                      type="button"
                      className="peers-link"
                      onClick={() => setArea(area === 'local' ? 'national' : 'local')}
                    >
                      {area === 'local' ? 'Se andre steder i Norge' : 'Se lokale treff'}
                    </button>
                  )}
                </p>
              )}
              <small>
                {demo
                  ? 'Fiktive bedrifter og nettsider.'
                  : 'Kilder · Enhetsregisteret og innlastede prosjektdata.'}{' '}
                Inntil fem mulige konkurrenter per område, basert på samme hovednæringskode eller
                bransjenavn. Sjekk at de tilbyr lignende tjenester.
              </small>
            </div>
            {peer && (
              <div ref={detail} style={{ scrollMarginTop: 80 }}>
                <Comparison
                  key={id(peer)}
                  {...props}
                  peer={peer}
                  saving={saving}
                  saved={saved[id(peer)]}
                  save={async (phone, queue) => {
                    setSaving(true)
                    try {
                      const message = await props.addProspect(peer, phone, queue)
                      setReceipt(message)
                      setSaved((prev) => ({ ...prev, [id(peer)]: message }))
                    } finally {
                      setSaving(false)
                    }
                  }}
                  apply={(text) => {
                    useOpening(text)
                    close()
                  }}
                />
              </div>
            )}
          </div>
          <button type="button" className="peers-link" onClick={close}>
            <X size={14} /> Lukk sammenligning
          </button>
        </div>
      )}
    </section>
  )
}

type Detail = Props & {
  peer: Peer
  apply: (text: string) => void
  saving: boolean
  saved?: string
  save: (phone: string, queue: boolean) => Promise<void>
}

function Comparison(props: Detail) {
  const { peer, lead, disabled, inCall, saving, canUse, demo } = props
  const [choice, setChoice] = useState<Angle>()
  const [mention, setMention] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [phone, setPhone] = useState(peer.phone || '')
  const [queue, setQueue] = useState(false)
  const [error, setError] = useState('')
  const lock = useRef(false)
  const { angle, tip, script } = guidance(lead, peer, choice, mention)
  const submit = async () => {
    if (saving || lock.current) return
    lock.current = true
    setError('')
    try {
      await props.save(businessPhone(phone), queue)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kunne ikke lagre. Prøv igjen.')
    } finally {
      lock.current = false
    }
  }
  return (
    <div className="peer-detail">
      <header>
        <div>
          <strong>{peer.company}</strong>
          <p>
            {peer.industry}
            {peer.city ? ' · ' + peer.city : ''}
          </p>
        </div>
        {peer.org && (
          <a href={registryLink(peer.org)} target="_blank" rel="noreferrer">
            Brønnøysund <ArrowUpRight size={13} />
          </a>
        )}
      </header>
      <div className="peer-pitch">
        <div className="peer-options" aria-label="Velg samtaletema">
          {(Object.keys(angles) as Angle[]).map((key) => (
            <button
              type="button"
              key={key}
              aria-pressed={key === angle}
              onClick={() => setChoice(key)}
            >
              {angles[key]}
            </button>
          ))}
        </div>
        <p>{tip}</p>
        <blockquote>«{script}»</blockquote>
        <label className="peer-mention">
          <input type="checkbox" checked={mention} onChange={(e) => setMention(e.target.checked)} />
          Nevn konkurrenten ved navn
        </label>
        <button
          type="button"
          className="peer-primary"
          disabled={!canUse || disabled}
          onClick={() => props.apply(script)}
        >
          Bruk i samtalemanus <ArrowRight size={15} />
        </button>
        {!canUse && (
          <small>Gå tilbake til åpningen i manuset for å bytte. Svarene dine er beholdt.</small>
        )}
      </div>
      <ComparisonSites lead={lead} peer={peer} demo={demo} />
      {props.saved ? null : peer.record ? (
        !peer.demo && (
          <button
            type="button"
            className="peers-link"
            disabled={disabled || inCall}
            onClick={() => props.inspectCustomer(peer.record!)}
          >
            Åpne kundekort <ArrowRight size={14} />
          </button>
        )
      ) : (
        <div className="peer-create">
          <button
            type="button"
            className="peers-link"
            disabled={disabled || saving}
            aria-expanded={showForm}
            onClick={() => setShowForm(!showForm)}
          >
            Legg til som lead <ChevronDown size={14} />
          </button>
          {showForm && (
            <div className="peer-confirm">
              <strong>
                {peer.company}
                {peer.org ? ' · ' + peer.org : ''}
              </strong>
              {demo ? (
                <p>Kun i demonstrasjonen. Ingen ekte telefonnumre.</p>
              ) : (
                <label>
                  Bekreft bedriftens telefonnummer
                  <input
                    type="tel"
                    value={phone}
                    placeholder="+47 …"
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </label>
              )}
              {props.queueName && (
                <label>
                  <input
                    type="checkbox"
                    checked={queue}
                    onChange={(e) => setQueue(e.target.checked)}
                  />{' '}
                  Legg også i ringelisten «{props.queueName}»
                </label>
              )}
              <small>Lagres i dette prosjektet. Ingen oppringing starter.</small>
              <button
                className="peer-primary"
                type="button"
                onClick={submit}
                disabled={disabled || saving || (!demo && !businessPhone(phone))}
              >
                {saving ? 'Lagrer …' : 'Lagre nytt lead'}
              </button>
              {error && <p role="alert">{error}</p>}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function ComparisonSites({ lead, peer, demo }: { lead: Lead; peer: Peer; demo: boolean }) {
  const [view, setView] = useState<View>('mobile')
  const [visible, setVisible] = useState(false)
  const sources = [
    { name: lead.company, url: assessment(lead).url, record: lead },
    { name: peer.company, url: peer.site, record: peer.record },
  ]
  const hasReport = sources.some((s) => evidence(s.record))
  const mark = (v?: boolean) => (v === true ? 'Funnet' : v === false ? 'Ikke sett' : 'Ukjent')
  return (
    <div className="peer-sites">
      <header>
        <strong>Nettsidene</strong>
        <div className="peers-switch">
          <button
            type="button"
            aria-label="Sammenlign mobil"
            aria-pressed={view === 'mobile'}
            onClick={() => setView('mobile')}
          >
            <Smartphone size={14} />
            Mobil
          </button>
          <button
            type="button"
            aria-label="Sammenlign PC"
            aria-pressed={view === 'desktop'}
            onClick={() => setView('desktop')}
          >
            <Monitor size={14} />
            PC
          </button>
        </div>
      </header>
      {hasReport ? (
        <>
          <div className="peer-table">
            <div>
              <strong>Funn</strong>
              <span>Kontakt øverst</span>
              <span>Bestilling</span>
              <span>Skjema</span>
              <span>Liten tekst</span>
              <span>Sideveis rull</span>
            </div>
            {sources.map((s, i) => {
              const report = evidence(s.record)
              const measured = report?.layout?.[view]
              return (
                <div key={i}>
                  <strong>{s.name}</strong>
                  {[
                    measured?.contact,
                    report?.booking,
                    report?.form,
                    measured?.small,
                    measured?.overflow,
                  ].map((v, j) => (
                    <span key={j} className={v ? 'peer-found' : ''}>
                      {mark(v)}
                    </span>
                  ))}
                </div>
              )
            })}
          </div>
          <small>
            Kun ferske målinger fra CRM-et. «Ikke sett» betyr at sjekken ikke fant funksjonen.
            «Ukjent» betyr at målingen mangler eller er eldre enn sju dager.
          </small>
        </>
      ) : (
        <p>
          Ingen ferske målinger.{' '}
          {sources.some((s) => s.url)
            ? 'Se etter kontakt og bestilling øverst på siden.'
            : 'Spør hvordan nye kunder tar kontakt.'}
        </p>
      )}
      {((demo && lead.id === '1' && !!peer.record && peer.record.id === 'demo-studio') ||
        (!demo && sources.some((s) => s.url))) && (
        <>
          <button
            className="peers-link"
            type="button"
            aria-expanded={visible}
            onClick={() => setVisible(!visible)}
          >
            {visible ? 'Skjul nettsider' : 'Vis nettsider'}
            <ChevronDown size={14} />
          </button>
          {visible && (
            <>
              <div className="peer-preview">
                {sources.map((s, i) => (
                  <div key={i}>
                    <strong>{s.name}</strong>
                    {s.url && !demo && (
                      <a href={s.url} target="_blank" rel="noreferrer">
                        Åpne nettsiden <ArrowUpRight size={14} />
                      </a>
                    )}
                    {s.url || demo ? (
                      <Preview demo={demo} competitor={demo && i === 1} view={view} url={s.url} />
                    ) : (
                      <p>Ingen registrert adresse</p>
                    )}
                  </div>
                ))}
              </div>
              <small>
                Visning uten skript. Noen sider blokkerer forhåndsvisning. Kontroller
                bestillingsløpet på originalen.
              </small>
            </>
          )}
        </>
      )}
    </div>
  )
}
