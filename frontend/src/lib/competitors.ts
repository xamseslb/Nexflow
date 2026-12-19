import type { Lead } from './crmTypes'
import { assessment } from './siteReview'

export type Peer = {
  company: string
  city: string
  industry: string
  org: string
  employees?: number
  site?: string
  local: boolean
  record?: Lead
  phone?: string
  demo?: boolean
}
export type Market = { rows: Peer[]; area?: string; code?: string; warning?: string }
type Entity = {
  organisasjonsnummer?: string
  navn?: string
  antallAnsatte?: number
  naeringskode1?: { kode?: string; beskrivelse?: string }
  forretningsadresse?: { kommunenummer?: string; kommune?: string; poststed?: string }
  hjemmeside?: string
  telefon?: string
  konkurs?: boolean
  underAvvikling?: boolean
  underTvangsavviklingEllerTvangsopplosning?: boolean
  slettedato?: string
  reservasjonsregisteret?: boolean
  reservertMotReklame?: boolean
}
const clean = (s: unknown) => (typeof s === 'string' ? s.trim() : '')
const normal = (s: string) => clean(s).toLocaleLowerCase('nb-NO').replace(/\s+/g, ' ')
const companyKey = (s: string) => normal(s).replace(/\s+(a\/?s|asa|enk)$/, '')
export const orgOf = (lead: Lead) => clean(lead.enrichment?.organization_number)
const count = (n: unknown) =>
  typeof n === 'number' && Number.isInteger(n) && n >= 0 ? n : undefined
const domain = (site?: string) => site && new URL(site).hostname.replace(/^www\./, '')
export const registryLink = (org: string) => 'https://virksomhet.brreg.no/nb/oppslag/enheter/' + org

function website(raw?: string) {
  const value = clean(raw).replace(/^http:\/\//i, 'https://')
  if (!value || /[\s\\@]/.test(value)) return
  try {
    const url = new URL(value.includes('://') ? value : 'https://' + value)
    if (
      url.protocol === 'https:' &&
      !url.port &&
      !url.username &&
      !url.password &&
      /^[\w.-]+\.[a-z]{2,}$/i.test(url.hostname) &&
      !/\.(local|internal|localhost)$/i.test(url.hostname)
    )
      return url.origin + url.pathname
  } catch {
    return
  }
}

export function businessPhone(value?: string) {
  const digits = clean(value)
    .replace(/[\s.()-]/g, '')
    .replace(/^(\+47|0047)/, '')
  return /^[2-9]\d{7}$/.test(digits) ? '+47' + digits : ''
}

// Only public organization numbers and classification codes cross this boundary.
// Never send CRM names, conversation details, credentials or a referrer to the registry.
const entities = 'https://data.brreg.no/enhetsregisteret/api/enheter'
async function read(path: string, signal: AbortSignal) {
  const response = await fetch(entities + path, {
    signal,
    referrerPolicy: 'no-referrer',
    credentials: 'omit',
    redirect: 'error',
  })
  if (!response.ok) throw new Error('Registeret svarte ikke')
  return response.json()
}

export async function market(lead: Lead, signal: AbortSignal): Promise<Market> {
  const org = orgOf(lead)
  if (!/^\d{9}$/.test(org))
    return { rows: [], warning: 'Uten organisasjonsnummer vises bare treff i prosjektet.' }
  const entity: Entity = await read('/' + org, signal)
  const code = entity.naeringskode1?.kode
  if (entity.organisasjonsnummer !== org || !code || !/^\d{2}\.\d{3}$/.test(code))
    return { rows: [], warning: 'Fant ingen sikker næringskode. Viser bare treff i prosjektet.' }
  const area = entity.forretningsadresse
  const municipality = area?.kommunenummer
  const local = municipality && /^\d{4}$/.test(municipality) ? municipality : undefined
  const query = async (place?: string) => {
    const params = new URLSearchParams({
      naeringskode: code,
      konkurs: 'false',
      size: '50',
      sort: 'antallAnsatte,DESC',
    })
    if (place) params.set('forretningsadresse.kommunenummer', place)
    const result = await read('?' + params, signal)
    const rows: Entity[] = result?._embedded?.enheter ?? []
    if (!Array.isArray(rows)) throw new Error('Uventet resultat')
    return rows.slice(0, 50)
  }
  const results = await Promise.allSettled([query(), ...(local ? [query(local)] : [])])
  const rows: Peer[] = []
  for (const result of results) {
    if (result.status !== 'fulfilled') continue
    for (const row of result.value) {
      const number = clean(row?.organisasjonsnummer)
      if (
        !/^\d{9}$/.test(number) ||
        number === org ||
        !clean(row.navn) ||
        row.naeringskode1?.kode !== code ||
        row.konkurs ||
        row.slettedato ||
        row.underAvvikling ||
        row.underTvangsavviklingEllerTvangsopplosning ||
        row.reservasjonsregisteret ||
        row.reservertMotReklame
      )
        continue
      const address = row.forretningsadresse
      rows.push({
        org: number,
        company: clean(row.navn),
        industry: clean(row.naeringskode1.beskrivelse) || lead.industry,
        employees: count(row.antallAnsatte),
        city: clean(address?.poststed) || clean(address?.kommune),
        local: !!local && address?.kommunenummer === local,
        site: website(row.hjemmeside),
        phone: businessPhone(row.telefon),
      })
    }
  }
  return {
    rows,
    area: clean(area?.kommune),
    code,
    warning: results.some((r) => r.status === 'rejected')
      ? 'Registersøket er ufullstendig. Prøv igjen.'
      : undefined,
  }
}

// Project records override public hits, including blocked records. A failed lookup
// must never turn a known reservation into a suggestion to create another lead.
export function peers(lead: Lead, records: Lead[], matches: Peer[]) {
  const project = records.filter((r) => r.project_id === lead.project_id && r.kind === 'b2b')
  const byOrg = new Map(project.filter(orgOf).map((r) => [orgOf(r), r]))
  const byName = new Map(project.map((r) => [companyKey(r.company), r]))
  const avoid = (r: Lead) =>
    r.blocked || r.review_required || r.last_decline_reason === 'do_not_contact'
  const restricted = project.filter(avoid)
  const blockedNames = new Set(restricted.map((r) => companyKey(r.company)))
  const blockedNumbers = new Set(restricted.map(orgOf).filter(Boolean))
  const knownPhones = new Set([...project, lead].map((r) => businessPhone(r.phone)).filter(Boolean))
  const candidates: Peer[] = [...matches]
  const sector = normal(lead.industry)
  for (const r of project) {
    if (!sector || normal(r.industry) !== sector) continue
    candidates.push({
      company: r.company,
      industry: r.industry,
      org: orgOf(r),
      city: r.city,
      record: r,
      employees: count(r.enrichment?.employees),
      local: !!normal(lead.city) && normal(lead.city) === normal(r.city),
      site: website(assessment(r).url),
    })
  }
  const names = new Set([companyKey(lead.company)])
  const numbers = new Set([orgOf(lead)])
  const own = domain(website(assessment(lead).url))
  const seen = new Set(own ? [own] : [])
  const output: Peer[] = []
  for (const item of candidates) {
    const key = companyKey(item.company)
    const record = item.record || (item.org ? byOrg.get(item.org) : undefined) || byName.get(key)
    if (
      !key ||
      names.has(key) ||
      (item.org && numbers.has(item.org)) ||
      record?.id === lead.id ||
      blockedNames.has(key) ||
      blockedNumbers.has(item.org) ||
      (record && (avoid(record) || (item.org && orgOf(record) && item.org !== orgOf(record)))) ||
      (!record && item.phone && knownPhones.has(item.phone))
    )
      continue
    const knownSite = record && website(assessment(record).url)
    if (
      item.site &&
      knownSite &&
      domain(item.site) !== domain(knownSite) &&
      record &&
      !orgOf(record)
    )
      continue
    const site = knownSite || item.site
    const host = domain(site)
    if (host && seen.has(host)) continue
    if (host) seen.add(host)
    numbers.add(item.org)
    names.add(key)
    output.push({ ...item, site, record })
  }
  return output
}

export function ranked(rows: Peer[], local: boolean, newOnly: boolean) {
  return rows
    .filter((p) => p.local === local && (!newOnly || !p.record))
    .sort((a, b) => {
      const size = (b.employees ?? -1) - (a.employees ?? -1)
      const evidence = Number(!!b.site) - Number(!!a.site)
      return (
        (local ? evidence || size : size || evidence) || a.company.localeCompare(b.company, 'nb')
      )
    })
    .slice(0, 5)
}

export type Angle = 'contact' | 'booking' | 'mobile' | 'visibility'
export const angles: Record<Angle, string> = {
  contact: 'Kontakt',
  booking: 'Bestilling',
  mobile: 'Mobil',
  visibility: 'Synlighet',
}
export function evidence(lead?: Lead) {
  if (!lead) return
  const result = assessment(lead)
  if (!result.checked && lead.enrichment?.source !== 'Eksempeldata') return
  return result.current
}

export function guidance(lead: Lead, peer: Peer, choice?: Angle, mention = true) {
  const target = evidence(lead)
  const rival = evidence(peer.record)
  const shop = /bilverksted|motorvogn|verksted|bilservice/i.test(lead.industry)
  const clinic = /klinikk|frisør|salong|lege|fysio/i.test(lead.industry)
  const task = shop
    ? 'bestille verkstedtime'
    : clinic
      ? 'bestille time'
      : /restaurant|servering/i.test(lead.industry)
        ? 'bestille bord'
        : /arkitekt|design|bygg|rørlegg|elektr/i.test(lead.industry)
          ? 'be om et tilbud'
          : 'ta kontakt'
  const mobile = target?.layout?.mobile
  const angle =
    choice ??
    (mobile?.overflow || mobile?.small || mobile?.contact === false
      ? 'mobile'
      : rival?.booking || shop || clinic
        ? 'booking'
        : rival?.form
          ? 'contact'
          : 'visibility')
  const intro =
    lead.status === 'callback'
      ? 'Jeg følger opp som avtalt.'
      : 'Jeg ringer om hvordan nye kunder finner ' + lead.company + '.'
  const name = lead.contact?.trim().split(/\s+/)[0]
  const hello = 'Hei' + (name ? ', ' + name : '') + '! ' + intro + ' Har du et øyeblikk? '
  const action = task === 'ta kontakt' ? 'sende en forespørsel' : task
  const alternative = mention ? peer.company : 'andre i bransjen'
  const comparison = 'Hvis en kunde vurderer både dere og ' + alternative
  const topic = {
    booking: comparison + ' etter stengetid, hvordan kan kunden ' + action + ' hos dere?',
    contact:
      comparison + ', hvor vil dere helst få den første henvendelsen – på telefon eller på nett?',
    mobile: comparison + ' på mobilen, hvor lett er det å ' + task + ' hos dere?',
    visibility:
      'Når noen sammenligner dere med ' +
      alternative +
      ', hva vil dere helst at de legger merke til først?',
  }
  const tip = {
    booking: rival?.booking
      ? 'Vi fant en bestillingslenke eller knapp hos ' +
        peer.company +
        '. Sjekk hva den faktisk gjør.'
      : 'Avklar om kunden kan sende en forespørsel uten å ringe.',
    contact: rival?.form
      ? 'Vi fant et skjema hos ' + peer.company + '. Spør hva kunden trenger å vite på forhånd.'
      : 'Finn ut hva som skjer når ingen svarer på telefonen.',
    mobile:
      mobile?.contact === false && rival?.layout?.mobile.contact
        ? 'Sjekken fant kontakt øverst på mobil hos ' +
          peer.company +
          ', men ikke hos ' +
          lead.company +
          '. Bekreft i forhåndsvisningen.'
        : mobile?.overflow
          ? 'Målingen tyder på sideveis rulling. Bekreft det i mobilvisningen.'
          : mobile?.small
            ? 'Målingen tyder på liten tekst. Se på mobilvisningen sammen.'
            : 'Sammenlign hvor lett det er å finne kontaktknappen på mobil.',
    visibility: 'Se hva bedriftene fremhever øverst på siden. Spør hva som skiller dem.',
  }
  return { angle, tip: tip[angle], script: hello + topic[angle] }
}
