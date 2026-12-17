import { test, expect } from '@playwright/test'
import { goToWorkspace } from './workspace-navigation'
import { assessment, conversation } from '../src/lib/siteReview'
import type { Lead } from '../src/lib/crmTypes'

test('missing, stale and untrusted data must not be pitched as findings', () => {
  const lead = {
    industry: 'Bilverksted',
    status: 'new',
    enrichment: {
      website_url: 'javascript:alert(1)',
      website_status: 'ok',
      website_checked_at: '2020-01-01',
      website_review: {
        version: 1,
        pages: 1,
        partial: false,
        booking: true,
        form: false,
        phone: false,
        email: false,
        viewport: true,
      },
    },
  } as unknown as Lead
  expect(assessment(lead).url).toBeUndefined()
  expect(assessment(lead).current).toBeUndefined()
  expect(assessment(lead).note).toContain('Eldre')
  expect(conversation(lead).question).not.toContain('Kan kundene bestille på nett')
  expect(conversation(lead, 'phone').choices[0].need).toBe('Flere bookinger')
  expect(assessment({ ...lead, enrichment: {} }).review).toBeUndefined()
})

test('compare mobile and desktop, follow the script and clear the answers for the next lead', async ({
  page,
}, info) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Åpne demonstrasjon' }).click()
  await goToWorkspace(page, 'Kunder')
  const desk = page.locator('.rd-grid')
  const site = desk.getByRole('region', { name: 'Nettsidesjekk' })
  const btn = (name: string) => desk.getByRole('button', { name, exact: true })
  await expect(site).toContainText('ikke sett øverst')
  await expect(desk).toContainText('fra mobilen')
  await btn('Se nettsiden').click()
  const preview = site.locator('.site-frame iframe').first()
  await expect(preview).toHaveAttribute('sandbox', '')
  await expect(preview).toHaveAttribute('title', 'Forhåndsvisning mobil')
  await btn('PC').click()
  await expect(site).toContainText('bestilling synlig øverst')
  await expect(preview).toHaveAttribute('title', 'Forhåndsvisning PC')
  await expect(page.frameLocator('.site-frame iframe').getByText('Kontakt oss')).toBeVisible()
  await btn('Forstørr visningen').click()
  const large = page.getByRole('dialog', { name: 'Stor forhåndsvisning' })
  await expect(large.locator('iframe')).toBeVisible()
  await large.getByRole('button', { name: 'Lukk' }).click()
  await btn('Lukk forhåndsvisning').click()
  await btn('Vanskelig på mobil').click()
  await btn('Finne kontakt').click()
  await expect(desk).toContainText('tydelig knapp for å be om et tilbud')
  await btn('Endre svar').click()
  await btn('Endre svar').click()
  await btn('På telefon').click()
  await expect(desk).toContainText('ingen rekker å ta telefonen')
  await btn('Mister kunder').click()
  await page.screenshot({ path: info.outputPath('review.png'), scale: 'css' })
  await btn('Bekreft behov · Flere henvendelser').click()
  await expect(btn('Flere henvendelser')).toHaveAttribute('aria-pressed', 'true')
  await btn('Endre svar').click()
  await btn('Fungerer fint').click()
  await expect(desk).toContainText('Avslutt høflig')
  await page.locator('.cq-browse').getByRole('button', { name: /Neste/ }).click()
  await expect(desk).not.toContainText('Fjord & Form')
  await expect(btn('På telefon')).toBeVisible()
  await expect(site).not.toContainText('bestilling synlig øverst')
})
