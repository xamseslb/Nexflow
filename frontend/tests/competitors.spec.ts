import { needsRefresh } from '../src/lib/siteReview'
import { test, expect, type Page } from '@playwright/test'
import { goToWorkspace } from './workspace-navigation'
import { businessPhone, market, peers, ranked, guidance, evidence } from '../src/lib/competitors'
import type { Lead } from '../src/lib/crmTypes'

const lead: Lead = {
  id: 'customer',
  company: 'Eksempelverksted AS',
  project_id: 'project',
  city: 'Oslo',
  kind: 'b2b',
  industry: 'Bilverksted',
  contact: 'Tor Hansen',
  phone: '',
  priority: 0,
  status: 'new',
  summary: '',
  blocked: false,
  enrichment: { organization_number: '123456789' },
}
test('registry lookup is scoped and filters secondary codes, reservations, duplicates and closed firms', async () => {
  const old = globalThis.fetch
  const urls: URL[] = []
  const customer = {
    organisasjonsnummer: '123456789',
    navn: lead.company,
    naeringskode1: { kode: '95.310' },
    forretningsadresse: { kommunenummer: '0301', kommune: 'Oslo' },
  }
  const entity = (n: number) => ({
    ...customer,
    organisasjonsnummer: String(900000000 + n),
    navn: 'Verksted ' + n,
    antallAnsatte: n,
  })
  globalThis.fetch = async (url, options) => {
    const u = new URL(String(url))
    urls.push(u)
    expect(options?.credentials).toBe('omit')
    expect(options?.referrerPolicy).toBe('no-referrer')
    return Response.json(
      !u.search
        ? customer
        : {
            _embedded: {
              enheter: [
                customer,
                ...Array.from({ length: 7 }, (_, n) => entity(n)),
                { ...entity(8), konkurs: true },
                { ...entity(9), reservertMotReklame: true },
                { ...entity(10), naeringskode1: { kode: '11.111' } },
                {
                  ...entity(11),
                  forretningsadresse: { kommunenummer: '5001' },
                  hjemmeside: 'javascript:alert(1)',
                },
              ],
            },
          },
    )
  }
  try {
    const signal = new AbortController().signal
    expect((await market({ ...lead, enrichment: {} }, signal)).rows).toEqual([])
    const result = await market(lead, signal)
    expect(urls).toHaveLength(5)
    expect(urls.filter((u) => u.searchParams.get('naeringskode') === '95.310')).toHaveLength(4)
    expect(
      urls.filter((u) => u.searchParams.get('forretningsadresse.kommunenummer') === '0301'),
    ).toHaveLength(2)
    expect(urls.join()).not.toMatch(/Eksempelverksted|Hansen/)
    const rows = peers(
      lead,
      [
        lead,
        {
          ...lead,
          id: 'other',
          company: 'Annet navn',
          blocked: true,
          enrichment: { organization_number: '900000006' },
        },
      ],
      result.rows,
    )
    expect(rows).toHaveLength(7)
    expect(ranked(rows, true, false).map((r) => r.employees)).toEqual([5, 4, 3, 2, 1])
    const national = ranked(rows, false, false)
    expect(national).toHaveLength(1)
    expect(national[0].site).toBeUndefined()
    expect(guidance(lead, national[0]).script).toContain('bestille verkstedtime')
    expect(evidence({ ...lead, enrichment: { website_checked_at: '2000-01-01' } })).toBeUndefined()
    expect(businessPhone('0047 22 22 22 22')).toBe('+4722222222')
    expect(businessPhone('123')).toBe('')
  } finally {
    globalThis.fetch = old
  }
})

test('similar local workshops come first, large companies stay accessible', () => {
  const target = { ...lead, enrichment: { employees: 12 } }
  const rows = peers(
    target,
    [],
    ['Bilglass AS', 'Verkstedkonsern', 'Byens bilverksted', 'Transport AS'].map((company, i) => ({
      company,
      employees: [12, 1354, 11, 12][i],
      city: 'Oslo',
      org: '',
      local: true,
      industry: lead.industry,
    })),
  )
  expect(ranked(rows, true, false)[0].company).toBe('Byens bilverksted')
  expect(ranked(rows, true, false).length).toBe(3)
  expect(ranked(rows, false, false, true).map((p) => p.employees)).toEqual([1354])
  expect(needsRefresh(target)).toBe(true)
  expect(
    needsRefresh({
      ...lead,
      enrichment: { website_checked_at: new Date().toISOString(), website_status: 'restricted' },
    }),
  ).toBe(false)
  expect(
    needsRefresh({
      ...lead,
      enrichment: { website_checked_at: '2020-01-01', website_status: 'restricted' },
    }),
  ).toBe(true)
})
test('manual website refresh in demo is explicit and never contacts live API', async ({ page }) => {
  const requests: string[] = []
  page.on('request', (r) => {
    if (r.method() === 'POST' && new URL(r.url()).pathname.endsWith('/website-review'))
      requests.push(r.url())
  })
  await openPanel(page)
  const check = page.getByRole('region', { name: 'Nettsidesjekk' })
  await check.getByRole('button', { name: 'Analyser på nytt' }).click()
  await expect(check).toContainText('viser eksempeldata')
  await page.getByRole('button', { name: /Før du ringer/ }).click()
  await expect(page.locator('.brief-facts')).toContainText('viser eksempeldata')
  expect(requests).toEqual([])
})
async function openPanel(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Åpne demonstrasjon' }).click()
  await goToWorkspace(page, 'Kunder')
  const panel = page.getByRole('region', { name: 'Konkurrentanalyse' })
  await panel.getByRole('button', { name: /Konkurrenter/ }).click()
  return panel
}
test('local and national comparison, previews and sales script stay with the current customer', async ({
  page,
}, info) => {
  const panel = await openPanel(page)
  const button = (name: RegExp) => panel.getByRole('button', { name })
  await expect(button(/Studio Bjørk/)).toHaveAttribute('aria-pressed', 'true')
  await expect(panel.locator('.peer-table')).toContainText('Funnet')
  await button(/Store aktører/).click()
  await expect(button(/Storbygruppen/)).toBeVisible()
  await button(/Ellers i Norge/).click()
  await expect(button(/Nordlinje/)).toBeVisible()
  await button(/Lokalt/).click()
  await button(/^Synlighet$/).click()
  await expect(panel.locator('blockquote')).toContainText('Studio Bjørk')
  await panel.getByLabel('Nevn konkurrenten ved navn').uncheck()
  await expect(panel.locator('blockquote')).not.toContainText('Studio Bjørk')
  await panel.getByLabel('Nevn konkurrenten ved navn').check()
  await expect
    .poll(() => panel.evaluate((el) => el.scrollWidth - el.clientWidth))
    .toBeLessThanOrEqual(1)
  await panel.screenshot({ path: info.outputPath('peers.png'), scale: 'css' })
  await button(/Vis nettsider/).click()
  const frames = panel.locator('.peer-preview iframe')
  await expect(frames).toHaveCount(2)
  await expect(frames.nth(1)).toHaveAttribute('sandbox', '')
  await button(/Sammenlign PC/).click()
  await expect(frames.first()).toHaveAttribute('title', 'Forhåndsvisning PC')
  await button(/Bruk i samtalemanus/).click()
  const script = page.locator('.rd-script')
  await expect(script).toContainText('Studio Bjørk')
  await script.getByRole('button', { name: 'Bruk standard' }).click()
  await expect(script).not.toContainText('Studio Bjørk')
  await button(/Konkurrenter/).click()
  await button(/Bruk i samtalemanus/).click()
  await script.getByRole('button', { name: 'På telefon' }).click()
  await button(/Konkurrenter/).click()
  await expect(button(/Bruk i samtalemanus/)).toBeDisabled()
  await button(/Lukk sammenligning/).click()
  await expect(script).toContainText('ingen rekker å ta telefonen')
  await page.locator('.cq-browse').getByRole('button', { name: /Neste/ }).click()
  await expect(page.locator('.rd-grid')).not.toContainText('Fjord & Form')
  await expect(script).not.toContainText('Studio Bjørk')
  await expect(script).not.toContainText('Bruk standard')
})

test('new prospect requires confirmation, does not start a call and is no longer offered as new', async ({
  page,
}) => {
  const requests: string[] = []
  page.on('request', (req) => {
    if (req.url().includes('brreg.no')) requests.push(req.url())
  })
  const panel = await openPanel(page)
  await panel.getByRole('button', { name: 'Finn lignende kunder' }).click()
  await expect(panel.getByRole('button', { name: /Vik Arkitektur/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await panel.getByRole('button', { name: 'Legg til som lead' }).click()
  await panel.getByRole('button', { name: 'Lagre nytt lead' }).click()
  await expect(panel).toContainText('Vik Arkitektur · Lagret i Kunder')
  await expect(panel.getByRole('button', { name: /Vik Arkitektur/ })).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: 'Simuler oppringing', exact: true }).first(),
  ).toBeVisible()
  expect(requests).toHaveLength(0)
})

test('comparing another business during a call keeps notes and the running timer', async ({
  page,
}) => {
  const panel = await openPanel(page)
  await panel.getByRole('button', { name: 'Lukk sammenligning' }).click()
  const desk = page.locator('.rd-grid')
  await desk.getByRole('button', { name: 'Simuler oppringing' }).click()
  await desk.getByRole('button', { name: 'Start samtaletid' }).click()
  await desk.getByLabel('Samtalenotat').fill('Kunden ønsker flere henvendelser')
  await panel.getByRole('button', { name: /Konkurrenter/ }).click()
  await panel.getByRole('button', { name: /Vik Arkitektur/ }).click()
  await panel.getByRole('button', { name: 'Bruk i samtalemanus' }).click()
  await expect(desk.locator('.rd-script')).toContainText('Vik Arkitektur')
  await expect(desk.getByRole('timer')).toContainText(':')
  await expect(desk.getByLabel('Samtalenotat')).toHaveValue('Kunden ønsker flere henvendelser')
})

test('a previous text-only check is retried once, measured or unavailable layouts are cached', () => {
  const report = {
    version: 1,
    pages: 1,
    partial: false,
    phone: false,
    email: false,
    form: false,
    booking: false,
    viewport: true,
  }
  const dimensions = { small: false, overflow: false, contact: true }
  const due = (extra: Record<string, unknown>) =>
    needsRefresh({
      ...lead,
      enrichment: {
        website_status: 'ok',
        website_checked_at: new Date().toISOString(),
        website_review: { ...report, ...extra },
      },
    })
  expect(due({})).toBe(true)
  expect(due({ layout: { mobile: dimensions, desktop: dimensions } })).toBe(false)
  expect(due({ layout_status: 'unavailable' })).toBe(false)
})
