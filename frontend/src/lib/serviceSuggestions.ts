import type { CatalogProduct } from './commerce'

// Deliberately local and explainable. Only active catalog services are suggested;
// industry patterns are hypotheses to discuss, never claims about this customer.
const sectors = [
  {
    match: /kiroprakt|klinikk|helse|tannleg|fysio|lege|behandl/i,
    label: 'klinikk og behandling',
    reception:
      'Kan redusere avbrudd ved å håndtere praktiske henvendelser og forespørsler om time.',
    question:
      'Hvor mye tid bruker dere på telefon og timeforespørsler? Unngå å samle helseopplysninger i salgssamtalen.',
  },
  {
    match: /bygg|elektr|rørlegg|håndverk|verksted|reparasjon/i,
    label: 'håndverk og service',
    reception: 'Kan samle oppdragsforespørsler mens ansatte er ute på jobb.',
    question: 'Hva skjer med nye henvendelser når dere er opptatt hos en kunde?',
  },
  {
    match: /restaurant|servering|hotell|overnatting|frisør|salong/i,
    label: 'booking og kundeservice',
    reception: 'Kan hjelpe med praktiske spørsmål og bookingforespørsler i travle perioder.',
    question: 'Hvilke booking- og kundespørsmål tar mest tid i dag?',
  },
  {
    match: /rådgiv|regnskap|advokat|konsulent|eiendom|arkitekt|design/i,
    label: 'rådgivning og kontortjenester',
    reception: 'Kan sortere nye henvendelser og gi medarbeideren et kort grunnlag før oppfølging.',
    question: 'Hvordan sorterer dere nye henvendelser og finner riktig ansvarlig?',
  },
] as const

export function serviceSuggestions(industry: string, catalog: CatalogProduct[]) {
  const sector = sectors.find((s) => s.match.test(industry))
  if (!sector) return []
  return catalog
    .filter((p) => p.active)
    .flatMap((service) => {
      const text = `${service.name} ${service.category}`.toLocaleLowerCase('nb-NO')
      let benefit = '',
        question = ''
      if (/nettside|webside|website|hjemmeside|webdesign/.test(text)) {
        benefit = 'Kan gjøre tjenester, kontaktinformasjon og bestillingsvei enklere å finne.'
        question =
          'Finner nye kunder riktig informasjon og tar de enkelt kontakt via dagens nettside?'
      } else if (
        /resepsjon|chatbot|chat.bot|assistent|agent|agency|automati|workflow|arbeidsflyt|human.in.the.loop/.test(
          text,
        )
      ) {
        benefit = sector.reception
        question = sector.question
      } else return []
      return [{ service, benefit, question, basis: sector.label }]
    })
    .slice(0, 3)
}
