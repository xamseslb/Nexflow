import { test, expect } from '@playwright/test'
import { goToWorkspace } from './workspace-navigation'
import { prepare, serviceFor, talkingPoint } from '../src/lib/salesBrief'
import type { Lead } from '../src/lib/crmTypes'
import type { CatalogProduct } from '../src/lib/commerce'
const lead = {
  company: 'Test AS',
  contact: 'Per Kari',
  industry: 'Bilverksted',
  city: 'Oslo',
  enrichment: {
    website_status: 'ok',
    website_review: {
      version: 1,
      pages: 1,
      partial: false,
      form: true,
      phone: true,
      email: true,
      booking: true,
      viewport: true,
      layout: {
        mobile: { contact: true, small: true, overflow: false },
        desktop: { contact: true, small: false, overflow: false },
      },
    },
  },
} as unknown as Lead

test('undated and stale checks never turn into evidence, and only approved signal fields leave local code', () => {
  for (const website_checked_at of [undefined, '2020-01-01', 'invalid', '2099-01-01']) {
    const result = prepare(
      { ...lead, enrichment: { ...lead.enrichment, website_checked_at } },
      [],
      false,
    )
    expect(result.signals.booking).toBeNull()
    expect(result.mobile).toContain('Ingen fersk')
    expect(result.suggested).toBe('booking')
    expect(talkingPoint(lead, result.signals, result.suggested).opening).toContain(
      'bestille verkstedtime',
    )
  }
  const valid = prepare(
    { ...lead, enrichment: { ...lead.enrichment, website_checked_at: new Date().toISOString() } },
    [],
    false,
  )
  expect(valid.suggested).toBe('mobile')
  expect(valid.mobile).toContain('liten tekst')
  expect(valid.signals).toEqual({
    sector: 'workshop',
    website: 'found',
    mobile_issue: true,
    contact_above_fold: true,
    booking: true,
    form: true,
    peer_advantage: 'unknown',
  })
  const noSite = prepare({ ...lead, enrichment: { website_status: 'missing' } }, [], false)
  expect(noSite.suggested).toBe('discovery')
  expect(noSite.web).toContain('Spør om de har en')
})
test('catalog suggestions respect active items and confirmed needs', () => {
  const catalog = [
    { active: false, name: 'Kontaktskjema' },
    { active: true, name: 'Nettside med kontaktskjema' },
    { active: true, name: 'SEO' },
  ] as CatalogProduct[]
  expect(serviceFor(catalog, 'Flere henvendelser', [])?.product).toBe(catalog[1])
  expect(serviceFor(catalog, 'Flere henvendelser', ['Synlighet i søk'])?.product).toBe(catalog[2])
  expect(serviceFor(catalog, 'Flere bookinger', [])).toBeUndefined()
  expect(serviceFor([], 'Flere henvendelser', [])).toBeUndefined()
})
test('pre-call briefing works locally, uses real catalog entries and resets between leads', async ({
  page,
}, info) => {
  const calls: string[] = []
  page.on('request', (req) => {
    if (/brief-angle|api.openai.com|api.anthropic.com|brreg.no/.test(req.url()))
      calls.push(req.url())
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Åpne demonstrasjon' }).click()
  await goToWorkspace(page, 'Kunder')
  const region = page.getByRole('region', { name: 'Før du ringer' })
  const toggle = region.getByRole('button', { name: /Før du ringer/ })
  await toggle.click()
  await expect(region).toContainText('Lokal analyse')
  await expect(region).toContainText('Studio Bjørk')
  await expect(region).toContainText('Vekstpakke')
  await expect(region.locator('blockquote')).toContainText('Emma')
  await expect(region.getByRole('button', { name: 'Mobil', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect
    .poll(() => region.evaluate((el) => el.scrollWidth - el.clientWidth))
    .toBeLessThanOrEqual(1)
  await region.screenshot({ path: info.outputPath('brief.png'), scale: 'css' })
  await region.getByRole('button', { name: 'Bestilling', exact: true }).click()
  await region.getByRole('button', { name: 'Bruk åpningen' }).click()
  const script = page.locator('.rd-script')
  await expect(script).toContainText('på kvelden')
  await expect(script).toContainText('før dere åpner igjen')
  await script.getByRole('button', { name: 'På telefon' }).click()
  await toggle.click()
  await expect(region.getByRole('button', { name: 'Bruk åpningen' })).toBeDisabled()
  await toggle.click()
  await page.locator('.cq-browse').getByRole('button', { name: /Neste/ }).click()
  await expect(script).not.toContainText('Emma')
  await expect(script).not.toContainText('før dere åpner igjen')
  expect(calls).toEqual([])
})

test('the proposed package is opt-in and retains the selected discount', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Åpne demonstrasjon' }).click()
  await goToWorkspace(page, 'Tjenester og priser')
  await page.getByRole('button', { name: 'Ny tjeneste', exact: true }).click()
  const form = page.getByRole('dialog', { name: 'Ny tjeneste' })
  await form.getByLabel('Tjenestenavn').fill('Bedrift med kontaktskjema')
  await form.getByLabel('Nettsidens totalpris i kroner').fill('30000')
  await form.getByLabel('Fast vedlikehold per måned i kroner').fill('499')
  await form.getByRole('button', { name: 'Lagre tjeneste' }).click()
  await expect(form).not.toBeVisible()
  await goToWorkspace(page, 'Kunder')
  const brief = page.getByRole('region', { name: 'Før du ringer' })
  await brief.getByRole('button', { name: /Før du ringer/ }).click()
  const quote = page.getByRole('region', { name: 'Hurtigpris' })
  await expect(quote.getByLabel('Nettsidepakke')).toHaveValue('')
  await brief.getByRole('button', { name: 'Velg i hurtigpris' }).click()
  await quote.getByLabel('Rabatt (%)').fill('10')
  await brief.getByRole('button', { name: 'Synlighet' }).click()
  await expect(brief).toContainText('Valgt i hurtigpris · Bedrift med kontaktskjema')
  await expect(quote.getByLabel('Rabatt (%)')).toHaveValue('10')
  await expect(quote).toContainText(/3.000,00/)
})
