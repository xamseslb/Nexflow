import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Building2, Headphones, MessageCircle, Tags, NotebookPen } from 'lucide-react'
import type { Lead } from '@/lib/crmTypes'
import { leadOpportunity } from '@/lib/leadOpportunity'
import { needs } from '@/lib/salesGuide'
import { followOn, replies } from '@/lib/callPrompts'
import { SalesGuide } from './SalesGuide'
import { useCallQuote, type CallQuote } from './useCallQuote'
import './call-desk.css'

type Props = {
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
  return (
    <Layout
      {...props}
      prompts={<Prompts lead={props.lead} quote={quote} locked={locked} />}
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
  dial,
  profile,
  activeCall,
  dialogue,
  prompts,
  assistant,
}: Props & { prompts?: ReactNode; assistant?: ReactNode }) {
  const [visited, setVisited] = useState(false)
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
              className="rd-dialogue"
              onToggle={(e) => {
                if (e.currentTarget.open) setVisited(true)
              }}
            >
              <summary>
                <NotebookPen size={15} />
                Notater, oppfølging og spesialist
              </summary>
              {visited && dialogue}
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

function Prompts({ lead, quote: q, locked }: { lead: Lead; quote: CallQuote; locked: boolean }) {
  const latest = q.answers[q.answers.length - 1]
  const site = leadOpportunity(lead).status
  const question =
    lead.status === 'callback'
      ? 'Jeg følger opp som avtalt. Hva har dere tenkt siden sist?'
      : site === 'found'
        ? 'Jeg ringer om nettsiden deres. Har du et øyeblikk? Hva vil dere at flere besøkende skal gjøre der?'
        : site === 'missing'
          ? 'Jeg ringer om hvordan folk finner dere på nett. Har du et øyeblikk? Har dere en egen nettside i dag?'
          : 'Jeg ringer om hvordan nye kunder finner dere. Har du et øyeblikk? Hvordan får dere henvendelser i dag?'
  return (
    <div className="rd-prompts">
      <div className="rd-say" aria-live="polite">
        <span>{latest ? 'Spør videre' : 'Forslag til åpning'}</span>
        <p>
          {latest
            ? followOn[latest]
            : 'Hei' +
              (lead.contact?.trim() ? ' ' + lead.contact.trim().split(/\s+/)[0] : '') +
              '! ' +
              question}
        </p>
      </div>
      <div className="rd-caption">Hva ønsker kunden?</div>
      <div className="rd-chips">
        {needs.map((n) => (
          <button
            key={n.label}
            type="button"
            disabled={locked}
            aria-pressed={q.answers.includes(n.label)}
            onClick={() => q.toggle(n.label)}
          >
            {n.label}
          </button>
        ))}
      </div>
      {latest && <p className="rd-hint">{needs.find((n) => n.label === latest)?.advice}</p>}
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
