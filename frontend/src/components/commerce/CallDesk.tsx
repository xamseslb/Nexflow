import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Building2, Headphones, MessageCircle, Tags, NotebookPen } from 'lucide-react'
import type { Lead } from '@/lib/crmTypes'
import { channels, conversation, type Route } from '@/lib/siteReview'
import { needs } from '@/lib/salesGuide'
import { followOn, replies } from '@/lib/callPrompts'
import { SalesGuide } from './SalesGuide'
import { useCallQuote, type CallQuote } from './useCallQuote'
import { Competitors, type ComparisonProps } from '../Competitors'
import { CallBrief } from './CallBrief'
import { AutomationPanel } from './AutomationPanel'
import { SpecialistDraftContext, type SpecialistDraft } from '../SpecialistWork'
import './call-desk.css'

type Props = ComparisonProps & {
  projectId: string
  lead: Lead
  demo: boolean
  disabled: boolean
  allowed: boolean
  activeCall: boolean
  profile: ReactNode
  dial: ReactNode
  dialogue: ReactNode
}

export function CallDesk(props: Props) {
  // Keep the sales catalog and order controls out of restricted sessions.
  if (!props.allowed) return <Layout {...props} />
  return <SalesDesk {...props} />
}

function SalesDesk(props: Props) {
  const quote = useCallQuote(props.projectId, props.demo)
  const [locked, setLocked] = useState(false)
  const [opening, setOpening] = useState('')
  const [route, setRoute] = useState<Route>()
  const prompt = useRef<HTMLDivElement>(null)
  const [follow, setFollow] = useState('')
  function applyPitch(text: string, followUp = '') {
    setFollow(followUp)
    setOpening(text)
    requestAnimationFrame(() => {
      prompt.current?.focus({ preventScroll: true })
      prompt.current?.scrollIntoView({ block: 'center' })
    })
  }
  return (
    <Layout
      {...props}
      answers={quote.answers}
      route={route}
      locked={locked}
      comparison={
        props.lead.kind === 'b2b' && (
          <>
            <CallBrief
              lead={props.lead}
              records={props.records}
              demo={props.demo}
              quote={quote}
              locked={locked || props.disabled}
              canApply={!locked && !route && !props.disabled}
              apply={applyPitch}
            />
            <Competitors
              {...props}
              inCall={props.activeCall}
              opening={follow ? '' : opening}
              useOpening={applyPitch}
              canUse={!locked && !route}
            />
          </>
        )
      }
      prompts={
        <div ref={prompt} tabIndex={-1}>
          <Prompts
            lead={props.lead}
            quote={quote}
            locked={locked}
            opening={opening}
            follow={follow}
            resetOpening={() => {
              setOpening('')
              setFollow('')
            }}
            route={route}
            setRoute={setRoute}
          />
        </div>
      }
      assistant={
        <SalesGuide
          projectId={props.projectId}
          demo={props.demo}
          lead={props.lead}
          disabled={props.disabled}
          quote={quote}
          onLock={setLocked}
        />
      }
    />
  )
}

function Layout({
  lead,
  demo,
  disabled,
  allowed,
  answers,
  route,
  locked,
  dial,
  profile,
  activeCall,
  dialogue,
  prompts,
  comparison,
  assistant,
}: Props & {
  comparison?: ReactNode
  prompts?: ReactNode
  assistant?: ReactNode
  answers?: CallQuote['answers']
  route?: Route
  locked?: boolean
}) {
  const [visited, setVisited] = useState(false)
  const [draft, setDraft] = useState<SpecialistDraft>()
  const notes = useRef<HTMLDetailsElement>(null)
  const [showAutomation, setShowAutomation] = useState(false)
  const guide = useRef<HTMLButtonElement>(null)
  const canGuide =
    lead.kind === 'b2b' &&
    !lead.blocked &&
    !lead.review_required &&
    lead.status !== 'declined' &&
    !!dialogue
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const desk = root.current
    if (!activeCall || !desk || !desk.offsetWidth) return
    const panel = desk.querySelector<HTMLElement>('.rd-call')
    if (panel) {
      panel.scrollTop = 0
      panel.scrollIntoView({ block: 'start' })
    }
  }, [activeCall])
  function jump(index: number) {
    const section = root.current?.querySelectorAll<HTMLElement>('.rd-panel')[index]
    section?.focus({ preventScroll: true })
    section?.scrollIntoView({ block: 'start' })
  }
  return (
    <div className="rd-root" ref={root}>
      {comparison}
      {canGuide && (
        <AutomationPanel
          lead={lead}
          demo={demo}
          firstContact={!allowed}
          answers={answers}
          route={route}
          disabled={disabled || !!locked}
          toggleRef={guide}
          open={showAutomation}
          setOpen={setShowAutomation}
          onDraft={(suggestion) => {
            setDraft(suggestion)
            setVisited(true)
            if (notes.current) notes.current.open = true
          }}
          back={() => jump(1)}
        />
      )}
      <nav className="rd-nav" aria-label="Snarveier i ringemodus">
        {['Kunde', 'Samtale', ...(assistant ? ['Tilbud'] : [])].map((label, index) => (
          <button key={label} type="button" onClick={() => jump(index)}>
            {label}
          </button>
        ))}
      </nav>
      <div className={assistant ? 'rd-grid' : 'rd-grid rd-basic'}>
        <section className="rd-panel rd-profile" aria-label="Kunde i ringemodus" tabIndex={-1}>
          <h3 className="rd-title">
            <Building2 size={17} />
            Kunde
          </h3>
          {profile}
          {dialogue && (
            <details
              ref={notes}
              className="rd-dialogue"
              onToggle={(e) => {
                if (e.currentTarget.open) setVisited(true)
              }}
            >
              <summary>
                <NotebookPen size={15} />
                Notater, oppfølging og spesialist
              </summary>
              {visited && (
                <SpecialistDraftContext.Provider value={draft}>
                  {dialogue}
                </SpecialistDraftContext.Provider>
              )}
            </details>
          )}
        </section>
        <section className="rd-panel rd-call" aria-label="Telefonsamtale" tabIndex={-1}>
          <h3 className="rd-title">
            <Headphones size={17} />
            Samtale
            <span className={activeCall ? 'rd-active' : ''}>
              {activeCall ? 'Pågår' : 'Før samtalen'}
            </span>
          </h3>
          {prompts}
          {canGuide && (
            <button
              className="rd-link"
              type="button"
              onClick={() => {
                setShowAutomation(true)
                guide.current?.focus({ preventScroll: true })
                guide.current?.scrollIntoView({ block: 'start' })
              }}
            >
              Utforsk automatisering
            </button>
          )}
          {dial}
        </section>
        {assistant && (
          <section className="rd-panel rd-assist" aria-label="Salgshjelp" tabIndex={-1}>
            <h3 className="rd-title">
              <Tags size={17} />
              Forslag og pris
            </h3>
            <Objections />
            {assistant}
          </section>
        )}
      </div>
    </div>
  )
}

function Prompts({
  lead,
  quote: q,
  locked,
  opening,
  follow,
  resetOpening,
  route,
  setRoute,
}: {
  lead: Lead
  quote: CallQuote
  locked: boolean
  opening: string
  follow: string
  resetOpening: () => void
  route?: Route
  setRoute: (route?: Route) => void
}) {
  const [choice, setChoice] = useState<number>()
  const latest = q.answers[q.answers.length - 1]
  const script = conversation(lead, route)
  const reply = choice === undefined ? undefined : script.choices[choice]
  const need = reply?.need
  function back() {
    if (reply) {
      setChoice(undefined)
      q.setDialogue(route ? channels[route] : '')
    } else {
      setRoute(undefined)
      q.setDialogue('')
    }
  }
  return (
    <div className="rd-prompts">
      <div className="rd-script">
        <div className="rd-caption">
          Samtalemanus
          {opening && !route && (
            <button type="button" className="rd-link" disabled={locked} onClick={resetOpening}>
              Bruk standard
            </button>
          )}
          {route && (
            <button type="button" className="rd-link" disabled={locked} onClick={back}>
              Endre svar
            </button>
          )}
        </div>
        {route && (
          <small>
            {channels[route]}
            {reply ? ' · ' + reply.label : ''}
          </small>
        )}
        <div className="rd-say" aria-live="polite">
          <span>
            {reply
              ? need
                ? 'Forslag til løsning'
                : 'Avslutt høflig'
              : route
                ? 'Spør videre'
                : opening
                  ? follow
                    ? 'Valgt fra «Før du ringer»'
                    : 'Valgt fra konkurrentanalyse'
                  : 'Forslag til åpning'}
          </span>
          <p>{reply?.pitch ?? (!route && opening ? opening : script.question)}</p>
          {opening && !route && (
            <small>
              Følg opp med «{follow || 'Hvordan tar de fleste kontakt med dere i dag?'}»
            </small>
          )}
        </div>
        {!reply && (
          <div className="rd-chips" aria-label="Svar fra kunden">
            {!route
              ? (Object.keys(channels) as Route[]).map((key) => (
                  <button
                    type="button"
                    key={key}
                    disabled={locked}
                    onClick={() => {
                      setRoute(key)
                      q.setDialogue(channels[key])
                    }}
                  >
                    {channels[key]}
                  </button>
                ))
              : script.choices.map((option, i) => (
                  <button
                    type="button"
                    key={option.label}
                    disabled={locked}
                    onClick={() => {
                      setChoice(i)
                      q.setDialogue(channels[route] + ' · ' + option.label)
                    }}
                  >
                    {option.label}
                  </button>
                ))}
          </div>
        )}
        {need && !q.answers.includes(need) && (
          <button
            className="rd-next"
            type="button"
            disabled={locked}
            onClick={() => q.toggle(need)}
          >
            Bekreft behov · {need}
          </button>
        )}
      </div>
      <div className="rd-needs">
        <div className="rd-caption">Hva ønsker kunden?</div>
        <div className="rd-chips">
          {needs.map((n) => (
            <button
              key={n.label}
              type="button"
              aria-pressed={q.answers.includes(n.label)}
              disabled={locked}
              onClick={() => q.toggle(n.label)}
            >
              {n.label}
            </button>
          ))}
        </div>
        {latest && (!reply || need) && (
          <div className="rd-hint" aria-live="polite">
            <strong>{followOn[latest]}</strong>
            <p>{needs.find((n) => n.label === latest)?.advice}</p>
          </div>
        )}
      </div>
    </div>
  )
}

function Objections() {
  const [selected, setSelected] = useState<number>()
  const response = selected === undefined ? undefined : replies[selected]
  return (
    <div className="rd-replies">
      <div className="rd-caption">
        <MessageCircle size={15} />
        Kunden sier
      </div>
      <div className="rd-chips">
        {replies.map(({ label }, index) => (
          <button
            key={label}
            type="button"
            aria-pressed={selected === index}
            onClick={() => setSelected(selected === index ? undefined : index)}
          >
            {label}
          </button>
        ))}
      </div>
      <div aria-live="polite">
        {response && (
          <div className="rd-say">
            <span>Forslag til svar</span>
            <p>{response.say}</p>
            <small>{response.action}</small>
          </div>
        )}
      </div>
    </div>
  )
}
