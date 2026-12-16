import type { Lead } from './crmTypes'

export type WebsiteStatus = 'found' | 'missing' | 'unknown'
export const websiteStatusLabels: Record<WebsiteStatus, string> = {
  found: 'Nettside funnet',
  missing: 'Ingen nettside funnet i kilden',
  unknown: 'Nettside ikke avklart',
}

/** A failed lookup is not evidence of an absent or poor website. Keep these rules
 * aligned with customer_directory's SQL expression, which runs before pagination. */
export function websiteStatus(lead: Pick<Lead, 'enrichment'>): WebsiteStatus {
  const facts = lead.enrichment || {}
  const url = typeof facts.website_url === 'string' ? facts.website_url.trim() : ''
  if (
    ['ok', 'no_text'].includes(String(facts.website_status)) ||
    /^https?:\/\/[^\s/?#@]+(?:[/?#][^\s]*)?$/i.test(url)
  )
    return 'found'
  return facts.website_status === 'missing' ? 'missing' : 'unknown'
}

export function leadOpportunity(lead: Pick<Lead, 'enrichment'>) {
  const status = websiteStatus(lead)
  return {
    status,
    label: websiteStatusLabels[status],
    // This is an explicit, provisional outreach order, not a predicted sale probability.
    rank: { missing: 0, unknown: 1, found: 2 }[status],
    focus: {
      missing: 'Avklar behov for en første nettside',
      unknown: 'Avklar dagens løsning først',
      found: 'Undersøk mulighet for forbedring',
    }[status],
    explanation: {
      missing:
        'Kilden har ingen nettside registrert. Spør om bedriften har en side før du foreslår en ny.',
      unknown: 'Oppslaget gir ikke et sikkert svar. Spør hvilken nettside bedriften bruker i dag.',
      found:
        'Bedriften har en registrert nettside. Spør hva som fungerer og hva de ønsker å forbedre; kvaliteten er ikke vurdert.',
    }[status],
  }
}
