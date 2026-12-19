import type { Lead } from './crmTypes'
import { websiteStatus } from './leadOpportunity'
import type { Need } from './salesGuide'

export type View = 'mobile' | 'desktop'
type Layout = { contact: boolean; small: boolean; overflow: boolean }
export const signs = {
  booking: 'Bookinglenke eller knapp',
  form: 'Kontaktskjema',
  phone: 'Ringelenke',
  email: 'E-postlenke',
  viewport: 'Mobilinnstilling',
}
type Report = Record<keyof typeof signs, boolean> & {
  version: 1
  pages: number
  partial: boolean
  layout?: Record<View, Layout>
  layout_status?: 'unavailable'
}

function validLayout(value: unknown): value is Layout {
  return (
    !!value &&
    typeof value === 'object' &&
    ['contact', 'small', 'overflow'].every(
      (k) => typeof (value as Record<string, unknown>)[k] === 'boolean',
    )
  )
}
function report(value: unknown): Report | undefined {
  if (!value || typeof value !== 'object') return
  const r = value as Report
  if (
    r.version !== 1 ||
    !Number.isInteger(r.pages) ||
    r.pages < 1 ||
    r.pages > 3 ||
    typeof r.partial !== 'boolean' ||
    !Object.keys(signs).every((k) => typeof r[k as keyof typeof signs] === 'boolean')
  )
    return
  return {
    ...r,
    layout: validLayout(r.layout?.mobile) && validLayout(r.layout?.desktop) ? r.layout : undefined,
  }
}

function safeLink(raw: unknown) {
  if (typeof raw !== 'string') return
  try {
    const url = new URL(raw)
    if (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.port &&
      url.hostname.includes('.') &&
      !/^[\d.]+$/.test(url.hostname)
    )
      return url.href
  } catch {
    return
  }
}

export function assessment(lead: Lead) {
  const info = lead.enrichment || {}
  const url = safeLink(info.website_url)
  const date =
    typeof info.website_checked_at === 'string' ? Date.parse(info.website_checked_at) : NaN
  const checked = Number.isFinite(date)
    ? new Date(date).toLocaleDateString('nb-NO', { timeZone: 'Europe/Oslo', dateStyle: 'medium' })
    : ''
  const outdated =
    (info.lookup_status === 'temporary_error' &&
      info.website_status !== 'ok' &&
      info.website_status !== 'no_text') ||
    info.website_status === 'temporary_error' ||
    (!!checked && Date.now() - date > 7 * 86400000)
  const available = ['ok', 'no_text'].includes(String(info.website_status))
  const review = available || outdated ? report(info.website_review) : undefined
  const status = websiteStatus(lead)
  const note = outdated
    ? 'Eldre opplysninger. Bekreft dagens løsning med kunden.'
    : status === 'missing'
      ? 'Ingen adresse i registeret. Spør om de har en nettside.'
      : info.website_status === 'restricted'
        ? 'Nettstedet tillater ikke sjekken.'
        : review
          ? ''
          : url
            ? 'Ingen detaljsjekk ennå. Bare registrert adresse og eventuelle tidligere opplysninger.'
            : 'Ikke nok opplysninger til å sjekke nettsiden.'
  return { url, checked, review, note, status, current: outdated ? undefined : review }
}

export function needsRefresh(lead: Lead) {
  const facts = lead.enrichment || {}
  const date = Date.parse(String(facts.website_checked_at || ''))
  const age = Date.now() - date
  if (!Number.isFinite(age) || age < 0 || age > 7 * 86400000) return true
  if (['missing', 'unsupported', 'restricted'].includes(String(facts.website_status))) return false
  const review = assessment(lead).current
  return !review?.layout && review?.layout_status !== 'unavailable'
}

export type Route = 'phone' | 'online' | 'mixed' | 'none' | 'mobile'
export const channels: Record<Route, string> = {
  phone: 'På telefon',
  online: 'På nett',
  mixed: 'Begge deler',
  none: 'Ingen nettside',
  mobile: 'Vanskelig på mobil',
}
type Option = { label: string; pitch: string; need?: Need }
export function conversation(lead: Lead, route?: Route) {
  const { status, current } = assessment(lead)
  const appointments =
    /motorvogn|bilverksted|verksted|frisør|salong|klinikk|behandl|tannleg|fysio/i.test(
      lead.industry,
    )
  const projects = /arkitekt|bygg|elektr|håndverk|rørlegg/i.test(lead.industry)
  const task = appointments ? 'bestille time' : projects ? 'be om et tilbud' : 'ta kontakt'
  const mobile = current?.layout?.mobile
  const hardToRead = mobile?.small || mobile?.overflow
  const first =
    lead.status === 'callback'
      ? 'Jeg følger opp som avtalt. Passer det å snakke litt om hvordan dere får inn henvendelser?'
      : status !== 'found'
        ? 'Jeg ringer om hvordan nye kunder finner dere. Har du et øyeblikk? Har dere egen nettside i dag, eller bruker dere andre kanaler?'
        : hardToRead
          ? 'Jeg ringer om nettsiden deres. Har du et øyeblikk? Når folk besøker siden fra mobilen, får de lett lest om tjenestene og tatt kontakt, eller må de ringe for å spørre?'
          : current?.booking
            ? 'Jeg ringer om nettsiden deres. Har du et øyeblikk? Kan kundene bestille på nett i dag, eller pleier de å ringe?'
            : current?.layout?.mobile.contact === false && current.layout.desktop.contact
              ? 'Jeg ringer om nettsiden deres. Har du et øyeblikk? Hvor lett synes dere det er å finne kontaktmulighetene fra mobilen?'
              : current?.form
                ? 'Jeg ringer om nettsiden deres. Har du et øyeblikk? Bruker kundene skjemaet, eller tar de helst kontakt på telefon?'
                : 'Jeg ringer om nettsiden deres. Har du et øyeblikk? Når kunder vil ' +
                  task +
                  ', pleier de å ringe eller ordner de det på nett?'
  const options: Record<Route, { question: string; choices: Option[] }> = {
    mobile: {
      question:
        'Hvor stopper det opp på mobilen? Er det vanskeligst å lese om det dere tilbyr, eller å finne ut hvordan man kan ' +
        task +
        '?',
      choices: [
        {
          label: 'Lese om tilbudet',
          need: 'Vise frem tjenester',
          pitch:
            'Hvilken tjeneste vil dere at folk skal se først? Vi kan vise dere hvordan den kan presenteres med større tekst og korte avsnitt på mobilen.',
        },
        {
          label: 'Finne kontakt',
          need: appointments ? 'Flere bookinger' : 'Flere henvendelser',
          pitch:
            'Vi kan vise dere en mobilforside med en tydelig knapp for å ' +
            task +
            '. Hva bør skje når kunden trykker på den?',
        },
      ],
    },
    phone: {
      question: 'Hva skjer når dere er opptatt og ingen rekker å ta telefonen?',
      choices: [
        {
          label: 'Mister kunder',
          need: appointments ? 'Flere bookinger' : 'Flere henvendelser',
          pitch: appointments
            ? 'Da kan vi se på en løsning der folk ber om en ledig time mens dere jobber. Trenger dere direkte booking eller holder det å sende et ønske?'
            : 'Kunne et kort skjema gjort at dere fikk inn forespørselen mens kunden fortsatt var interessert?',
        },
        {
          label: 'Ringer tilbake',
          need: 'Flere henvendelser',
          pitch:
            'Hva om kunden la igjen hva det gjelder og ønsket tidspunkt, slik at dere var forberedt når dere ringer tilbake?',
        },
      ],
    },
    online: {
      question: 'Hva savner dere i løsningen dere bruker i dag?',
      choices: [
        {
          label: 'For få tar kontakt',
          need: 'Flere henvendelser',
          pitch:
            'Hva om vi gjorde det enklere å ' +
            task +
            ' rett fra forsiden? Hva må kunden vite først?',
        },
        {
          label: 'Få finner oss',
          need: 'Synlighet i søk',
          pitch:
            'Hvilken tjeneste og hvilket område vil dere helst bli funnet på? Da kan vi se på hvordan dere presenterer det.',
        },
      ],
    },
    mixed: {
      question: 'Hva må folk fortsatt ringe dere om etter at de har vært inne på nettsiden?',
      choices: [
        {
          label: 'De samme spørsmålene',
          need: 'Automatisere kundeservice',
          pitch:
            'Hvilke spørsmål går igjen? Vi kan se på tydeligere svar på siden eller en digital assistent.',
        },
        {
          label: 'Avtale tidspunkt',
          need: 'Flere bookinger',
          pitch:
            'Ville det spart dere tid om kunden kunne velge et tidspunkt direkte? Hvordan holder dere oversikt over ledige tider nå?',
        },
      ],
    },
    none: {
      question: 'Hva skulle en første nettside gjort enklere for dere?',
      choices: [
        {
          label: 'Vise hva vi gjør',
          need: 'Vise frem tjenester',
          pitch:
            'Da kunne vi vist frem konkrete eksempler på det dere gjør. Hvilke oppdrag ønsker dere flere av?',
        },
        {
          label: 'Få forespørsler',
          need: 'Flere henvendelser',
          pitch:
            'Da kan vi samle det viktigste på én side med en tydelig vei til å ' +
            task +
            '. Hvilke opplysninger trenger dere?',
        },
      ],
    },
  }
  if (!route)
    return {
      question:
        'Hei' +
        (lead.contact?.trim() ? ' ' + lead.contact.trim().split(/\s+/)[0] : '') +
        '! ' +
        first,
      choices: [] as Option[],
    }
  return {
    question: options[route].question,
    choices: [
      ...options[route].choices,
      {
        label: 'Fungerer fint',
        pitch: 'Så bra! Da lar vi det ligge. Takk for at du tok deg tid, og ha en fin dag.',
      },
    ],
  }
}
