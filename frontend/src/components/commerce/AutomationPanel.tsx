import { useRef, useState, type Ref } from 'react'
import {
  ArrowDown,
  ArrowRight,
  CalendarClock,
  Check,
  ChevronDown,
  Headset,
  Mail,
  PhoneIncoming,
  Workflow,
  Repeat2,
} from 'lucide-react'
import type { Lead } from '@/lib/crmTypes'
import type { Route } from '@/lib/siteReview'
import type { Need } from '@/lib/salesGuide'
import { prepare } from '@/lib/salesBrief'
import { automationGuide, type Opportunity } from '@/lib/automationGuide'
import { adviceInput, diagnostic, frequencyLabels, type Frequency } from '@/lib/automationAdvice'
import { useAutomationAdvice } from './useAutomationAdvice'
import type { SpecialistDraft } from '../SpecialistWork'
import './call-brief.css'
import './automation.css'

const icons = {
  phone: PhoneIncoming,
  schedule: CalendarClock,
  mail: Mail,
  service: Headset,
  follow: Repeat2,
}
type Props = {
  lead: Lead
  demo: boolean
  firstContact: boolean
  answers?: Need[]
  route?: Route
  disabled: boolean
  toggleRef: Ref<HTMLButtonElement>
  open: boolean
  setOpen: (value: boolean) => void
  onDraft: (draft: SpecialistDraft) => void
  back: () => void
}

export function AutomationPanel({
  lead,
  demo,
  firstContact,
  answers,
  route,
  disabled,
  toggleRef,
  open,
  setOpen,
  onDraft,
  back,
}: Props) {
  const [intro, setIntro] = useState(firstContact)
  const [choice, setChoice] = useState<Opportunity | 'none'>()
  const [frequency, setFrequency] = useState<Frequency>()
  const result = useRef<HTMLDivElement>(null)
  const { signals } = prepare(lead, [], demo)
  const { topic, options, example } = automationGuide(signals, answers, route)
  const selected = options.find((o) => o.id === choice)
  const external = !demo && import.meta.env.VITE_ENABLE_AUTOMATION_AI === 'true'
  const advice = useAutomationAdvice(
    external && open && !disabled && choice !== 'none',
    lead.project_id,
    lead.id,
    adviceInput(signals, route, intro, answers, selected?.id, frequency),
    options.map((o) => o.id),
  )
  const suggested =
    selected ?? options.find((o) => o.id === advice.result?.opportunity) ?? options[0]
  const next = diagnostic(suggested, frequency, advice.result?.focus)
  const source = advice.result
    ? advice.result.provider === 'openai'
      ? 'OpenAI'
      : 'Claude'
    : 'Regelbaserte forslag'
  const prioritize = external && choice !== 'none' && (
    <div className="auto-advice">
      <button
        type="button"
        disabled={disabled || advice.pending || !!advice.result}
        onClick={advice.ask}
      >
        {advice.pending
          ? 'Henter råd …'
          : advice.result
            ? 'Råd fra ' + source
            : advice.failed
              ? 'Prøv AI igjen'
              : 'Be AI om råd'}
      </button>
      <small role="status">
        {advice.failed
          ? 'AI er utilgjengelig. Lokale forslag vises.'
          : advice.result
            ? 'Endre svar for å få et nytt råd.'
            : 'Sender kun faste kategorier om bransje, nettside og samtale.'}
      </small>
    </div>
  )
  const contact = lead.contact?.trim().split(/\s+/)[0]
  const opening = intro
    ? 'Hei' +
      (contact ? ' ' + contact : '') +
      '! Jeg ringer om hvordan dere håndterer kundehenvendelser. Har du et øyeblikk?'
    : route === 'none' || signals.website === 'missing'
      ? 'Kan jeg spørre litt om hvordan dere jobber i dag?'
      : 'Vi har snakket om nettsiden. Jeg er også nysgjerrig på det som skjer etterpå.'
  function select(value: Opportunity | 'none') {
    if (value !== choice) setFrequency(undefined)
    setChoice(value)
    requestAnimationFrame(() => {
      const node = result.current
      if (node && node.getBoundingClientRect().bottom > window.innerHeight)
        node.scrollIntoView({ block: 'nearest' })
    })
  }
  return (
    <section className="call-brief auto-panel" aria-label="AI og automatisering">
      <button
        type="button"
        className="brief-toggle"
        aria-expanded={open}
        ref={toggleRef}
        onClick={() => setOpen(!open)}
      >
        <span className="brief-logo">
          <Workflow size={19} />
        </span>
        <strong>AI og automatisering</strong>
        <span className="brief-lead">
          {selected?.name ??
            (choice === 'none'
              ? 'Ingen behov nå'
              : options[0].name + ' + ' + (options.length - 1) + ' forslag')}
        </span>
        <ChevronDown size={17} />
      </button>
      {open && (
        <div className="auto-content">
          <header>
            <div>
              <strong>{lead.company}</strong>
              <small>
                {lead.industry || 'Ukjent bransje'} · {source}
              </small>
            </div>
            <div className="brief-topics" role="group" aria-label="Når i samtalen">
              <button type="button" aria-pressed={intro} onClick={() => setIntro(true)}>
                Første kontakt
              </button>
              <button type="button" aria-pressed={!intro} onClick={() => setIntro(false)}>
                Etter nettsiden
              </button>
            </div>
          </header>
          <div className="brief-pitch auto-intro">
            <blockquote>
              «{opening} Hva gjør dere {topic}?»
            </blockquote>
          </div>
          <div className="auto-grid">
            <div className="auto-options" role="group" aria-label="Kundens svar om automatisering">
              <strong>Hva sier kunden?</strong>
              {options.map((o) => {
                const Icon = icons[o.id]
                return (
                  <button
                    key={o.id}
                    type="button"
                    aria-pressed={choice === o.id}
                    onClick={() => select(o.id)}
                  >
                    <Icon size={17} />
                    <span>
                      {o.answer}
                      <small>{o.name}</small>
                    </span>
                    {choice === o.id && <Check size={16} />}
                  </button>
                )
              })}
              <button type="button" aria-pressed={choice === 'none'} onClick={() => select('none')}>
                Ingen behov nå
              </button>
            </div>
            <div className="brief-pitch auto-result" ref={result} aria-live="polite">
              {selected ? (
                <>
                  <header>
                    <strong>{selected.name}</strong>
                    <button
                      type="button"
                      onClick={() => {
                        setChoice(undefined)
                        setFrequency(undefined)
                      }}
                    >
                      Nullstill svar
                    </button>
                  </header>
                  <div>
                    <b>Hvor ofte skjer dette?</b>
                    <div
                      className="brief-topics auto-frequency"
                      role="group"
                      aria-label="Hvor ofte skjer dette?"
                    >
                      {(Object.keys(frequencyLabels) as Frequency[]).map((key) => (
                        <button
                          type="button"
                          aria-pressed={frequency === key}
                          key={key}
                          onClick={() => setFrequency(frequency === key ? undefined : key)}
                        >
                          {frequencyLabels[key]}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <b>Spør videre · {next.title}</b>
                    <blockquote>«{next.question}»</blockquote>
                  </div>
                  {prioritize}
                  {frequency === 'rare' ? (
                    <div>
                      <b>Avklar om det er verdt å gå videre</b>
                      <p>
                        «Når det skjer så sjelden, er dette noe dere vil bruke tid på, eller skal vi
                        la det ligge?»
                      </p>
                    </div>
                  ) : (
                    <div>
                      <b>Hvis kunden vil høre mer</b>
                      <p>«{selected.pitch}»</p>
                    </div>
                  )}
                  <div className="brief-service">
                    <small>
                      Avklar interessen før du går videre. Du kan redigere utkastet før du sender
                      det.
                    </small>
                    <button
                      className="brief-action"
                      type="button"
                      disabled={disabled}
                      onClick={() =>
                        onDraft({
                          need:
                            selected.name +
                            ' – ' +
                            selected.goal +
                            (frequency
                              ? ' Hyppighet oppgitt av kunden: ' +
                                frequencyLabels[frequency].toLocaleLowerCase('nb-NO') +
                                '.'
                              : ''),
                          question: selected.check,
                        })
                      }
                    >
                      Lag utkast til spesialist <ArrowRight size={16} />
                    </button>
                  </div>
                </>
              ) : choice === 'none' ? (
                <>
                  <strong>Avslutt temaet</strong>
                  <blockquote>
                    «Det høres ut som dere har en løsning som fungerer. Takk for at du fortalte om
                    det!»
                  </blockquote>
                  <small>Ingen endring i tilbudet eller kundens status.</small>
                </>
              ) : (
                <>
                  <strong>Utforsk først · {suggested.name}</strong>
                  <small>{next.title} · Mulig behov, må avklares med kunden</small>
                  <blockquote>«{next.question}»</blockquote>
                  {prioritize}
                  <p>«{example} Hva skjer fra kunden tar kontakt til saken er løst?»</p>
                  <p>
                    Velg det som passer med kundens svar for å få et oppfølgingsspørsmål og en mulig
                    løsning.
                  </p>
                </>
              )}
              <button
                type="button"
                className="auto-back"
                onClick={() => {
                  setOpen(false)
                  requestAnimationFrame(back)
                }}
              >
                <ArrowDown size={15} /> Tilbake til samtalen
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
