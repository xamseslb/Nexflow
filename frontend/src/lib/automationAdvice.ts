import type { Opportunity } from './automationGuide'
import type { Signals } from './salesBrief'
import type { Route } from './siteReview'
import type { Need } from './salesGuide'

export const frequencyLabels = { daily: 'Daglig', weekly: 'Ukentlig', rare: 'Sjeldnere' }
export type Frequency = keyof typeof frequencyLabels
export const focusLabels = {
  process: 'Slik jobber de i dag',
  impact: 'Tid og konsekvenser',
  tools: 'Systemer de bruker',
  human: 'Når ansatte må overta',
}
type Focus = keyof typeof focusLabels
const questions: Record<Opportunity, Record<Exclude<Focus, 'process'>, string>> = {
  phone: {
    impact: 'På en travel dag, hvor mange rekker dere å ringe tilbake før dere stenger?',
    tools: 'Hvor ser dere hvem som har ringt, og hvem som allerede har fått svar?',
    human: 'Hvilke telefoner må gå direkte til en ansatt, selv når dere har det travelt?',
  },
  schedule: {
    impact:
      'Hvor mye tid går med til å finne et tidspunkt som passer, eller til å flytte en avtale?',
    tools: 'Hvilket system viser hvilke tider som faktisk er ledige?',
    human: 'Er det noen typer bestillinger dere alltid må vurdere selv?',
  },
  mail: {
    impact: 'Når det er travelt, hvor lenge må en ny kunde vente på svar på e-post?',
    tools: 'Bruker dere en felles innboks, eller har hver ansatt sin egen?',
    human: 'Hvem bør lese gjennom og godkjenne et svarutkast før det sendes?',
  },
  service: {
    impact: 'Hvor mye av dagen går med til å svare på de samme spørsmålene?',
    tools: 'Hvor finner dere oppdaterte svar som alle ansatte kan bruke?',
    human: 'Hvilke spørsmål vil dere at en ansatt alltid skal ta seg av?',
  },
  follow: {
    impact: 'Hva skjedde sist en henvendelse ble liggende litt for lenge?',
    tools: 'Hvor holder dere oversikt over hvem som venter på svar i dag?',
    human: 'Hvem bør få en påminnelse når en kunde fortsatt venter på svar?',
  },
}

const priorities: Partial<Record<Need, Opportunity>> = {
  'Automatisere kundeservice': 'service',
  'Flere bookinger': 'schedule',
  'Flere henvendelser': 'follow',
  'Selge på nett': 'service',
}

// Construct a new allowlist for this endpoint. Never spread a lead, script, notes or quote.
export function adviceInput(
  signals: Signals,
  route: Route | undefined,
  intro: boolean,
  needs: Need[] = [],
  answer?: Opportunity,
  frequency?: Frequency,
) {
  const noSite = route === 'none'
  return {
    sector: signals.sector,
    website: noSite ? 'missing' : signals.website,
    booking: noSite ? null : signals.booking,
    form: noSite ? null : signals.form,
    channel: route ?? null,
    stage: intro ? 'first' : 'after',
    priority:
      needs
        .map((need) => priorities[need])
        .reverse()
        .find(Boolean) ?? null,
    answer: answer ?? null,
    frequency: answer ? (frequency ?? null) : null,
  }
}
export type Advice = { provider: 'openai' | 'claude'; opportunity: Opportunity; focus: Focus }
export function isAdvice(
  value: unknown,
  available: Opportunity[],
  answer?: Opportunity,
): value is Advice {
  if (!value || typeof value !== 'object') return false
  const item = value as Advice
  return (
    (item.provider === 'openai' || item.provider === 'claude') &&
    available.includes(item.opportunity) &&
    (!answer || answer === item.opportunity) &&
    typeof item.focus === 'string' &&
    Object.hasOwn(focusLabels, item.focus)
  )
}

export function diagnostic(
  option: { id: Opportunity; question: string },
  frequency?: Frequency,
  focus?: Focus,
) {
  const topic =
    focus ??
    (frequency === 'rare'
      ? 'impact'
      : frequency === 'daily'
        ? option.id === 'service'
          ? 'human'
          : 'tools'
        : frequency === 'weekly'
          ? 'impact'
          : 'process')
  return {
    title: focusLabels[topic],
    question: topic === 'process' ? option.question : questions[option.id][topic],
  }
}
