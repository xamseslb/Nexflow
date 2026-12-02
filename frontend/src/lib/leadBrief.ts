// Lager kort samtalegrunnlag og telefonbeskrivelser fra lagrede lead-fakta.
// Utfører ikke scraping; worker har allerede hentet kildene.

import type { Lead } from './crmTypes'

export type WebsitePhone = {
  phone: string
  source_url: string
  contact_name?: string
  contact_role?: string
}

const clean = (value: unknown) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''

export function shortText(value: string, limit = 200) {
  const text = clean(value)
  const sentences = text.match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)/g) || [text]
  const preview = sentences.slice(0, 2).join(' ').replace(/\s+/g, ' ').trim()
  return preview.length <= limit
    ? preview
    : preview.slice(0, limit - 3).replace(/\s+\S*$/, '') + '…'
}
export const phoneKey = (value: string) => {
  const digits = value.replace(/\D/g, '')
  return digits.length === 8 ? '47' + digits : digits.replace(/^0047/, '47')
}

/** Old enrichment records contain only number + source and remain valid. */
export function websitePhones(value: unknown): WebsitePhone[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  return value.filter((item): item is WebsitePhone => {
    try {
      const url = new URL(item?.source_url)
      const valid =
        /^\+47[2-9]\d{7}$/.test(item?.phone) &&
        url.protocol === 'https:' &&
        !url.username &&
        !url.password &&
        !seen.has(item.phone)
      if (valid) seen.add(item.phone)
      return valid
    } catch {
      return false
    }
  })
}

export function phoneDescription(phone: WebsitePhone, count: number): string {
  const name = clean(phone.contact_name)
  const role = clean(phone.contact_role)
  if (name && role) return `${name} · ${role}`
  if (name) return `${name} · Stilling ikke oppgitt`
  if (role) return role
  return count === 1 ? 'Eneste nummer som ble funnet' : 'Kontaktperson ikke oppgitt'
}

/** Extract a short reading preview; never invent needs or attach a registry CEO to a phone. */
export function leadBrief(lead: Lead) {
  const facts = lead.enrichment || {}
  const phones = websitePhones(facts.website_phones)
  const phone = clean(lead.phone) || phones[0]?.phone || ''
  const matched = phones.find((item) => phoneKey(item.phone) === phoneKey(phone))
  const count = new Set([
    ...phones.map((item) => phoneKey(item.phone)),
    ...(phone ? [phoneKey(phone)] : []),
  ]).size
  const identity =
    matched && (clean(matched.contact_name) || clean(matched.contact_role))
      ? phoneDescription(matched, count)
      : clean(lead.contact)
        ? `Registrert kontakt: ${clean(lead.contact)}`
        : count === 1
          ? 'Eneste nummer som ble funnet'
          : 'Kontaktperson ikke oppgitt'
  const fullSummary = clean(lead.summary) || clean(facts.website_summary)
  const summary = shortText(fullSummary)
  const context = [
    clean(lead.industry) || clean(facts.industry),
    clean(lead.city) || clean(facts.city),
    typeof facts.employees === 'number' && Number.isFinite(facts.employees) && facts.employees >= 0
      ? `${facts.employees} ansatte`
      : '',
  ]
    .filter(Boolean)
    .join(' · ')
  return {
    phone,
    identity,
    source: matched?.source_url,
    needsReview: !clean(lead.phone),
    summary,
    fullSummary,
    context,
  }
}
