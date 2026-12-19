import type { Lead } from './crmTypes'
import type { CatalogProduct } from './commerce'
import { evidence, type Peer } from './competitors'
import { assessment } from './siteReview'
import { rankServices, type Need } from './salesGuide'

export const topics = {
  mobile: 'Mobil',
  booking: 'Bestilling',
  contact: 'Henvendelser',
  discovery: 'Synlighet',
}
export type Topic = keyof typeof topics
export type Signals = {
  sector: 'workshop' | 'appointments' | 'restaurant' | 'projects' | 'retail' | 'other'
  website: 'found' | 'missing' | 'unknown'
  mobile_issue: boolean | null
  contact_above_fold: boolean | null
  form: boolean | null
  booking: boolean | null
  peer_advantage: 'contact' | 'form' | 'booking' | 'unknown'
}
function industry(value: string): Signals['sector'] {
  if (/motorvogn|bilverksted|bilservice|bilglass/i.test(value)) return 'workshop'
  if (/salong|klinikk|frisør|tannleg|fysio|behandl|legepraksis/i.test(value)) return 'appointments'
  if (/restaurant|servering|kafé|kafevirksom/i.test(value)) return 'restaurant'
  if (/arkitekt|håndverk|design|elektr|bygge|anlegg|rørlegg|snekker|malerarbeid/i.test(value))
    return 'projects'
  if (/butikk|detaljhandel|varehandel/i.test(value)) return 'retail'
  return 'other'
}
const actions: Record<Signals['sector'], string> = {
  workshop: 'bestille verkstedtime',
  appointments: 'bestille time',
  restaurant: 'bestille bord',
  projects: 'be om et tilbud',
  retail: 'spørre om en vare',
  other: 'ta kontakt',
}

type Review = ReturnType<typeof evidence>
function advantage(own: Review, rival: Review): Signals['peer_advantage'] {
  if (own?.layout?.mobile.contact === false && rival?.layout?.mobile.contact) return 'contact'
  if (own?.booking === false && rival?.booking) return 'booking'
  if (own?.form === false && rival?.form) return 'form'
  return 'unknown'
}
function layoutSummary(layout: NonNullable<Review>['layout'], device: 'mobile' | 'desktop') {
  const item = layout?.[device]
  if (!item) return 'Ingen fersk måling av utseendet.'
  return [
    item.contact ? 'Kontakt synlig øverst' : 'Kontakt ikke sett øverst',
    item.overflow ? 'mulig sideveis rulling' : '',
    item.small ? 'mulig liten tekst' : '',
  ]
    .filter(Boolean)
    .join(' · ')
}
export function prepare(lead: Lead, candidates: Peer[], demo: boolean, now = Date.now()) {
  const site = assessment(lead)
  // Undated example reports must never stand in for measured production results.
  function measured(record?: Lead) {
    if (!record) return
    const stamp = Date.parse(String(record.enrichment?.website_checked_at ?? ''))
    if (
      !(demo && record.enrichment?.source === 'Eksempeldata') &&
      (!Number.isFinite(stamp) || stamp > now || now - stamp > 7 * 86400000)
    )
      return
    return evidence(record)
  }
  const own = measured(lead)
  const mobile = own?.layout?.mobile
  const comparisons = candidates.map((p) => ({
    peer: p,
    delta: advantage(own, measured(p.record)),
  }))
  const sample = comparisons.find((c) => c.delta !== 'unknown') ?? comparisons[0]
  const delta = sample?.delta ?? 'unknown'
  const sector = industry(lead.industry)
  const signals: Signals = {
    sector,
    website: site.status,
    mobile_issue: mobile ? mobile.overflow || mobile.small : null,
    contact_above_fold: mobile?.contact ?? null,
    booking: own?.booking ?? null,
    form: own?.form ?? null,
    peer_advantage: delta,
  }
  const appointment = ['workshop', 'appointments', 'restaurant'].includes(sector)
  const suggested: Topic =
    site.status !== 'found'
      ? 'discovery'
      : mobile && (mobile.small || mobile.overflow || !mobile.contact)
        ? 'mobile'
        : (appointment && !own?.booking) || delta === 'booking'
          ? 'booking'
          : own?.form === false || delta === 'form'
            ? 'contact'
            : 'discovery'
  const feature = {
    contact: 'kontakt øverst på mobil',
    form: 'et skjema',
    booking: 'en bestillingslenke',
    unknown: '',
  }
  const comparison = !sample
    ? 'Ingen sikre bransjetreff i de innlastede dataene.'
    : delta === 'unknown'
      ? sample.peer.company + ' er en mulig konkurrent. Ingen dokumentert forskjell å vise.'
      : 'Sjekken fant ' +
        feature[delta] +
        ' hos ' +
        sample.peer.company +
        ', men så det ikke hos ' +
        lead.company +
        '. Kontroller sidene før du nevner dette.'
  const source = own
    ? (demo ? 'Eksempeldata' : 'Nettsidesjekk ' + site.checked) +
      (own.partial ? ' · delvis sjekket' : '')
    : 'Ingen fersk detaljsjekk'
  return {
    signals,
    suggested,
    comparison,
    source,
    mobile: layoutSummary(own?.layout, 'mobile'),
    desktop: layoutSummary(own?.layout, 'desktop'),
    web: own
      ? [
          own.form ? 'Skjema funnet' : 'Skjema ikke sett',
          own.booking ? 'Bestilling funnet' : 'Bestilling ikke sett',
        ].join(' · ')
      : site.status === 'missing'
        ? 'Ingen nettside registrert i kilden. Spør om de har en.'
        : site.status === 'found'
          ? 'Adresse registrert. Sjekk dagens løsning med kunden.'
          : 'Nettsiden er ikke avklart.',
  }
}
export function talkingPoint(lead: Lead, signals: Signals, topic: Topic) {
  const task = actions[signals.sector]
  const first = lead.contact?.trim().split(/\s+/)[0]
  const greeting =
    'Hei' +
    (first ? ', ' + first : '') +
    '! ' +
    (lead.status === 'callback'
      ? 'Jeg følger opp som avtalt.'
      : 'Jeg ringer om hvordan nye kunder finner ' + lead.company + '.') +
    ' Har du et øyeblikk? '
  const where = lead.city ? ' i ' + lead.city : ''
  const options: Record<Topic, { title: string; question: string; follow: string; need: Need }> = {
    mobile: {
      title: signals.mobile_issue ? 'Sjekk lesbarheten på mobil' : 'Veien fra mobil til kontakt',
      question:
        signals.contact_above_fold === false
          ? 'Når en kunde vil ' +
            task +
            ' fra mobilen, hva bør de kunne gjøre med én gang, uten å lete på siden?'
          : 'Hvis noen vil ' + task + ' fra mobilen, hva er det første de må gjøre hos dere?',
      follow: 'Får de ordnet det med én gang, eller må de ringe for å få hjelp?',
      need: 'Flere henvendelser',
    },
    booking: {
      title: 'Hva skjer etter stengetid?',
      question:
        'Når en kunde vil ' +
        (task === 'ta kontakt' ? 'sende en forespørsel' : task) +
        ' på kvelden, hvordan løser dere det i dag?',
      follow: 'Hva kunne kunden gjort selv på nett før dere åpner igjen?',
      need: ['workshop', 'appointments', 'restaurant'].includes(signals.sector)
        ? 'Flere bookinger'
        : 'Flere henvendelser',
    },
    contact: {
      title: 'Når ingen rekker å svare',
      question:
        'Når dere er opptatt og en ny kunde vil ' +
        task +
        ', hvordan fanger dere opp henvendelsen?',
      follow: 'Hva trenger dere å vite for å kunne hjelpe kunden med én gang?',
      need: 'Flere henvendelser',
    },
    discovery: {
      title:
        signals.website === 'found'
          ? 'Hva bør kunden finne først?'
          : 'Avklar hvordan kundene finner dem',
      question:
        signals.website === 'found'
          ? 'Når noen' +
            where +
            ' sammenligner dere med andre, hva vil dere helst at de skal legge merke til først?'
          : 'Hvordan finner nye kunder' +
            where +
            ' dere i dag – har dere en nettside, eller kommer de via andre kanaler?',
      follow: 'Hva vil dere at flere skal spørre om?',
      need: signals.sector === 'projects' ? 'Vise frem tjenester' : 'Synlighet i søk',
    },
  }
  const point = options[topic]
  return { ...point, opening: greeting + point.question }
}
export function serviceFor(catalog: CatalogProduct[], need: Need, confirmed: Need[]) {
  const interests = confirmed.length ? confirmed : [need]
  const match = rankServices(catalog, interests).find((row) => row.matches.length)
  if (match)
    return { product: match.product, reason: 'Katalogtreff · ' + match.matches.join(' · ') }
  if (confirmed.length || need === 'Flere bookinger') return
  const website = catalog.find(
    (p) => p.active && (p.is_package || /nettside|webside/i.test(p.name)),
  )
  if (website)
    return { product: website, reason: 'Mulig utgangspunkt. Avklar innholdet med leder.' }
}
