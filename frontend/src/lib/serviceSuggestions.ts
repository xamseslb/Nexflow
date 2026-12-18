import type { CatalogProduct } from './commerce'

// Deliberately local and explainable. Only active catalog services are suggested;
// industry patterns are hypotheses to discuss, never claims about this customer.
const sectors = [
  {
    match: /kiroprakt|klinikk|helse|tannleg|fysio|lege|behandl/i,
    website:
      'Hvor enkelt er det for nye pasienter å finne riktig behandling og be om time på mobilen?',
    reception:
      'Kan redusere avbrudd ved å håndtere praktiske henvendelser og forespørsler om time.',
    question: 'Hvor mye tid bruker dere på telefon og timeforespørsler?',
    tip: 'Unngå å samle helseopplysninger i salgssamtalen.',
  },
  {
    match: /motorvogn|bilverksted|bilservice|bilreparasjon/i,
    website:
      'Når noen vil bestille verkstedtime fra mobilen, kan de velge tjeneste og sende en forespørsel, eller må de ringe?',
    reception: 'Kan ta imot forespørsler mens mekanikerne er opptatt.',
    question: 'Hva skjer med telefonene dere ikke rekker å svare på når dere står på verkstedet?',
  },
  {
    match: /bygg|elektr|rørlegg|håndverk|verksted|reparasjon/i,
    website: 'Hvordan bruker kundene nettsiden for å beskrive et oppdrag og be om pris?',
    reception: 'Kan samle oppdragsforespørsler mens ansatte er ute på jobb.',
    question: 'Hva skjer med nye henvendelser når dere er opptatt hos en kunde?',
  },
  {
    match: /restaurant|servering|hotell|overnatting|frisør|salong/i,
    website: 'Kan kundene sjekke ledige tider og bestille på mobilen uten å ringe dere?',
    reception: 'Kan hjelpe med praktiske spørsmål og bookingforespørsler i travle perioder.',
    question: 'Hvilke booking- og kundespørsmål tar mest tid i dag?',
  },
  {
    match: /rådgiv|regnskap|advokat|konsulent|eiendom|arkitekt|design/i,
    website: 'Hvordan finner nye kunder eksempler på det dere gjør og ber om et tilbud?',
    reception: 'Kan sortere nye henvendelser og gi medarbeideren et kort grunnlag før oppfølging.',
    question: 'Hvordan sorterer dere nye henvendelser og finner riktig ansvarlig?',
  },
] as const

type Suggestion = {
  title: string
  question: string
  tip?: string
  benefit: string
  services: CatalogProduct[]
}

export function serviceSuggestions(industry: string, catalog: CatalogProduct[]): Suggestion[] {
  const sector = sectors.find((s) => s.match.test(industry))
  if (!sector) return []
  // One conversation per need. A new price tier should never repeat the question
  // or push another need out of the list.
  const website: Suggestion = {
    title: 'Nettside og kontakt',
    question: sector.website,
    benefit:
      'En tydelig vei fra tjeneste til kontakt kan gjøre det enklere å sende en forespørsel.',
    services: [],
  }
  const reception: Suggestion = {
    title: 'Håndtering av henvendelser',
    question: sector.question,
    tip: 'tip' in sector ? sector.tip : undefined,
    benefit: sector.reception,
    services: [],
  }
  for (const service of catalog) {
    if (!service.active) continue
    const text = service.name + ' ' + service.category
    if (service.is_package || /nettside|webside|website|hjemmeside|webdesign/i.test(text)) {
      website.services.push(service)
    } else if (
      /resepsjon|chatbot|chat.bot|assistent|agent|agency|automati|workflow|arbeidsflyt|human.in.the.loop/i.test(
        text,
      )
    ) {
      reception.services.push(service)
    }
  }
  return [website, reception].filter((group) => group.services.length > 0)
}
