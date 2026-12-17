import type { CatalogProduct } from './commerce'

export const needs = [
  {
    label: 'Flere henvendelser',
    match: /kontaktskjema|kontaktform|henvendels|tilbudsskjema/i,
    advice: 'Gjør det enkelt å be om et tilbud fra mobilen.',
  },
  {
    label: 'Vise frem tjenester',
    match: /flere sider|[2-9] sider|fem sider|ti sider|portefølje|tjenesteside/i,
    advice: 'Vis hva dere leverer med egne sider eller referanseprosjekter.',
  },
  {
    label: 'Flere bookinger',
    match: /booking|timebestill|reservasjon/i,
    advice: 'Avklar om kunden trenger direkte timebestilling eller bare en forespørsel.',
  },
  {
    label: 'Synlighet i søk',
    match: /\bseo\b|søkemotor|google|lokale søk/i,
    advice: 'Finn ut hvilke tjenester og steder bedriften vil bli funnet på.',
  },
  {
    label: 'Selge på nett',
    match: /nettbutikk|e-handel|handlekurv/i,
    advice: 'Avklar antall varer, betaling og levering før du lover en nettbutikk.',
  },
  {
    label: 'Automatisere kundeservice',
    match: /chatbot|chat.bot|resepsjon|assistent|automatis|ai.agent/i,
    advice: 'Spør hvilke gjentakende spørsmål en digital assistent kan ta først.',
  },
] as const
export type Need = (typeof needs)[number]['label']

// Rank by explicit catalog evidence only. A match is a discussion point,
// never a promise that a feature is included or a reason to override price.
export function rankServices(catalog: CatalogProduct[], answers: Need[]) {
  return catalog
    .filter((p) => p.active)
    .map((product) => ({
      product,
      matches: needs
        .filter(
          (n) =>
            answers.includes(n.label) &&
            n.match.test([product.name, product.category, product.description].join(' ')),
        )
        .map((n) => n.label),
    }))
    .sort((a, b) => b.matches.length - a.matches.length)
}

export const steps = [
  ['Kunde', 'Hvem snakker du med?', 'Bekreft navn og rolle før du går videre.'],
  ['I dag', 'Hvordan løser dere det i dag?', 'Spør hva de vil beholde før du foreslår noe nytt.'],
  [
    'Behov',
    'Hva skal nettsiden hjelpe dere med?',
    'Velg det kunden selv trekker frem. Du kan velge flere behov.',
  ],
  [
    'Forslag',
    'Hvilken pakke passer best?',
    'Bruk treffene som utgangspunkt. Bekreft innholdet i pakken med kunden.',
  ],
  [
    'Pris',
    'Hvordan ønsker dere å betale?',
    'Vis hva kunden betaler nå og hva som fortsetter etter siste avdrag.',
  ],
  [
    'Avklaring',
    'Hvem tar beslutningen?',
    'Avklar hvem som skal følge opp, og hva dere gjør videre.',
  ],
  [
    'Oversikt',
    'Stemmer dette med samtalen?',
    'Les opp pris og innhold. Du kan gå tilbake og rette svar før lagring.',
  ],
] as const

export const objections = [
  [
    'Vi har allerede en nettside',
    'Hva fungerer godt i dag, og er det noe dere skulle ønske kundene kunne gjøre enklere?',
  ],
  [
    'Det blir for dyrt',
    'Er det totalprisen eller månedsbeløpet som er utfordringen? Vi kan se på en mindre pakke eller en annen betalingsplan.',
  ],
  ['Vi må tenke på det', 'Hva trenger dere å avklare først? Når passer det at jeg ringer tilbake?'],
] as const

export const terms = [
  [
    'SEO',
    'Søkemotoroptimalisering gjør innholdet enklere å finne og forstå for søkemotorer. Det gir ingen garanti for plassering.',
  ],
  ['Domene', 'Adressen til nettsiden. Avklar hvem som eier den og har tilgang til å endre den.'],
  ['Hosting', 'Drift av nettstedet på en server. Sjekk om det er inkludert i pakken.'],
  [
    'Vedlikehold',
    'Løpende arbeid etter lansering. Gå gjennom hva månedsprisen dekker i den valgte pakken.',
  ],
  [
    'AI-resepsjonist',
    'En digital assistent som kan svare på vanlige spørsmål og formidle beskjeder. Avklar kanaler og når en ansatt skal overta.',
  ],
] as const
