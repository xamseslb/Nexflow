import { expect, test } from '@playwright/test'
import { leadOpportunity, websiteStatus } from '../src/lib/leadOpportunity'

test('website evidence distinguishes absent registration from an unavailable lookup', () => {
  expect(websiteStatus({ enrichment: { website_status: 'missing' } })).toBe('missing')
  for (const website_status of ['temporary_error', 'unsupported', 'timeout', '']) {
    expect(websiteStatus({ enrichment: { website_status } })).toBe('unknown')
  }
  expect(websiteStatus({ enrichment: {} })).toBe('unknown')
  expect(websiteStatus({ enrichment: { website_url: 'javascript:alert(1)' } })).toBe('unknown')
  expect(websiteStatus({ enrichment: { website_url: 'https://user:pass@example.no' } })).toBe(
    'unknown',
  )
  expect(websiteStatus({ enrichment: { website_url: 'https://example.no/a b' } })).toBe('unknown')
  for (const website_status of ['ok', 'no_text']) {
    expect(websiteStatus({ enrichment: { website_status } })).toBe('found')
  }
  // A cached source remains evidence of a website even when today's refresh failed.
  expect(
    websiteStatus({
      enrichment: { website_status: 'temporary_error', website_url: 'https://example.no/' },
    }),
  ).toBe('found')
})

test('provisional outreach grouping makes no unsupported website quality claims', () => {
  const missing = leadOpportunity({ enrichment: { website_status: 'missing' } })
  const unknown = leadOpportunity({ enrichment: {} })
  const found = leadOpportunity({ enrichment: { website_status: 'ok' } })
  expect(missing.explanation).toContain('Spør om bedriften har en side')
  expect(found.explanation).toContain('kvaliteten er ikke vurdert')
  expect([missing.rank, unknown.rank, found.rank]).toEqual([0, 1, 2])
})
