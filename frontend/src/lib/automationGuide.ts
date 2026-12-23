import type { Signals } from './salesBrief'
import type { Need } from './salesGuide'
import type { Route } from './siteReview'

const solutions = {
  phone: {
    name: 'AI-resepsjonist',
    answer: 'Vi rekker ikke telefonen',
    goal: 'Fange opp flere anrop når de ansatte er opptatt.',
    question: 'Hva må dere vite når dere ringer tilbake?',
    pitch:
      'En digital resepsjonist kan ta imot beskjeder og gi dere en prioritert ringeliste. Hvilke samtaler må alltid rett til en ansatt?',
    check:
      'Avklar hvilke opplysninger som trengs for tilbakeringing, og når en ansatt skal overta samtalen.',
  },
  schedule: {
    name: 'Automatisk timebestilling',
    answer: 'Vi avtaler alt manuelt',
    goal: 'Bruke mindre tid på å avtale og flytte bestillinger.',
    question: 'Hva kan kunden bestille selv, og hva må dere godkjenne først?',
    pitch:
      'Vi kan se på å vise ledige tider og sende en bekreftelse automatisk. Hvilken kalender bruker dere i dag?',
    check: 'Avklar kalender, kapasitet og hvilke bestillinger som må godkjennes.',
  },
  mail: {
    name: 'E-postagent',
    answer: 'E-post blir liggende',
    goal: 'Svare raskere på e-post med utkast som en ansatt godkjenner.',
    question: 'Hvilke e-poster skriver dere nesten samme svar på hver gang?',
    pitch:
      'En e-postagent kan sortere innboksen og lage svarutkast som dere godkjenner. Bruker dere Gmail eller et annet system?',
    check:
      'Avklar e-postsystem, hvilke meldinger som kan sorteres, og hvem som skal godkjenne svarutkast.',
  },
  service: {
    name: 'Kundeservice med AI',
    answer: 'De samme spørsmålene går igjen',
    goal: 'Håndtere vanlige spørsmål raskere og sende vanskelige saker til en ansatt.',
    question: 'Hva er det vanligste spørsmålet dere får i løpet av en dag?',
    pitch:
      'En assistent kan svare på enkle spørsmål fra informasjon dere har godkjent. Ved usikkerhet tar en ansatt over. Hvem bør få de sakene?',
    check: 'Avklar godkjente svar, hvilke saker som alltid går til mennesker, og hvem som overtar.',
  },
  follow: {
    name: 'Automatisk oppfølging',
    answer: 'Vi mister oversikten underveis',
    goal: 'Følge opp henvendelser og tilbud til riktig tid.',
    question: 'Hvor i prosessen er det lettest å glemme å følge opp?',
    pitch:
      'Vi kan se på en påminnelse til den som har saken når et svar uteblir. Hvor lenge pleier dere å vente før dere følger opp?',
    check:
      'Avklar når en påminnelse skal utløses, hvem som skal få den, og når oppfølgingen skal stoppe.',
  },
}
export type Opportunity = keyof typeof solutions
type Profile = { topic: string; order: Opportunity[]; example: string }
const profiles: Record<Signals['sector'], Profile> = {
  workshop: {
    topic: 'når noen vil bestille verkstedtime mens alle er opptatt',
    order: ['phone', 'schedule', 'follow'],
    example: 'En kunde ringer om hjulskift mens dere står på verkstedet.',
  },
  appointments: {
    topic: 'når noen vil flytte en time mens dere har en kunde',
    order: ['schedule', 'phone', 'service'],
    example: 'En kunde vil flytte en time etter stengetid.',
  },
  restaurant: {
    topic: 'når noen vil bestille bord midt i middagsrushet',
    order: ['schedule', 'phone', 'mail'],
    example: 'En gjest vil reservere bord til et større selskap.',
  },
  projects: {
    topic: 'når en ny forespørsel kommer inn mens dere er ute på et oppdrag',
    order: ['mail', 'follow', 'phone'],
    example: 'En kunde ber om et pristilbud uten å beskrive omfanget.',
  },
  retail: {
    topic: 'når en kunde spør om en vare mens dere har kø i butikken',
    order: ['service', 'mail', 'follow'],
    example: 'En kunde vil vite om en vare kan hentes i dag.',
  },
  other: {
    topic: 'når en kunde tar kontakt utenfor åpningstiden',
    order: ['phone', 'mail', 'service'],
    example: 'En kunde ønsker svar før dere åpner igjen.',
  },
}

// Keep the ranking inputs categorical. Contact details and free text stay in the CRM.
export function automationGuide(
  signals: Pick<Signals, 'sector' | 'booking' | 'form'>,
  needs: readonly Need[] = [],
  route?: Route,
) {
  const profile = profiles[signals.sector]
  const priority: Opportunity[] = []
  if (needs.includes('Automatisere kundeservice')) priority.push('service')
  if (needs.includes('Flere bookinger')) priority.push('schedule')
  if (needs.includes('Selge på nett')) priority.push('service')
  if (route === 'phone') priority.push('phone')
  if (needs.includes('Flere henvendelser')) priority.push('follow')
  if (signals.booking && route !== 'none') priority.push('schedule')
  if (signals.form && route !== 'none') priority.push('mail')
  const ordered = new Set([
    ...priority,
    ...profile.order,
    ...(Object.keys(solutions) as Opportunity[]),
  ])
  const options = [...ordered].map((id) => {
    const option = { id, ...solutions[id] }
    if (id === 'schedule') {
      if (signals.sector === 'restaurant') option.name = 'Automatisk bordbestilling'
      if (signals.booking && route !== 'none') {
        option.question = 'Når noen bestiller på nett, hva gjør dere fortsatt manuelt?'
        option.pitch =
          'Vi kan undersøke om dagens løsning kan håndtere endringer og påminnelser. Hva ville spart dere mest tid?'
      }
    }
    if (id === 'mail' && signals.form && route !== 'none')
      option.question =
        'Kommer svarene fra skjemaet på nettsiden inn i samme innboks som annen e-post?'
    if (id === 'phone' && signals.sector === 'workshop')
      option.question =
        'Når dere ringer tilbake, trenger dere registreringsnummeret, hva bilen trenger, eller begge deler?'
    if (id === 'follow' && signals.sector === 'projects')
      option.question =
        'Når dere har sendt et tilbud, hvordan husker dere hvem som skal ringes opp?'
    if (id === 'service' && signals.sector === 'retail')
      option.question = 'Gjelder spørsmålene oftest lagerstatus, levering eller retur?'
    return option
  })
  return { ...profile, options }
}
