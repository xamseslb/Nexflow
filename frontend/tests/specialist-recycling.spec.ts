import { test, expect, type Page } from '@playwright/test'
import { serviceSuggestions } from '../src/lib/serviceSuggestions'
import type { CatalogProduct } from '../src/lib/commerce'

test.use({ timezoneId: 'Europe/Oslo' })
async function navigate(page: Page, name: string) {
  const menu = page.getByRole('button', { name: 'Åpne meny' })
  if (await menu.isVisible()) await menu.click()
  await page.getByRole('navigation').getByRole('button', { name, exact: true }).click()
}
async function service(page: Page, name: string) {
  await navigate(page, 'Tjenester og priser')
  await page.getByRole('button', { name: 'Ny tjeneste', exact: true }).click()
  const form = page.getByRole('dialog', { name: 'Ny tjeneste' })
  await form.getByLabel('Type', { exact: true }).selectOption('service')
  await form.getByLabel('Tjenestenavn').fill(name)
  await form.getByLabel('Pris i kroner').fill('15000')
  await form.getByRole('button', { name: 'Lagre tjeneste' }).click()
  await expect(form).not.toBeVisible()
}
test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Åpne demonstrasjon' }).click()
})

test('timing objection keeps the date and is searchable without remaining in active queue', async ({
  page,
}) => {
  await navigate(page, 'Kunder')
  const queue = page.locator('.customer-next-card')
  await queue.getByRole('button', { name: 'Simuler oppringing' }).click()
  await queue.getByRole('button', { name: 'Nei / avslag', exact: true }).click()
  await queue.getByLabel('Avslagsårsak').selectOption('timing')
  await queue.getByRole('button', { name: 'Om 6 måneder', exact: true }).click()
  const dateInput = queue.getByLabel('Når er kunden aktuell igjen?')
  await expect(dateInput).not.toHaveValue('')
  await dateInput.fill('2027-09-15T09:00')
  await queue.getByLabel('Samtalenotat').fill('Ønsker kontakt etter sommeren.')
  await queue.getByRole('button', { name: 'Lagre og vis neste kontakt' }).click()
  await expect(queue.getByRole('heading', { name: 'Nordlys Elektro' })).toBeVisible()
  await page.getByRole('button', { name: 'Full liste', exact: true }).click()
  await page.getByLabel('Avslagskategori').selectOption('timing')
  await expect(page.locator('.customer-row')).toHaveCount(1)
  await page.locator('.customer-row').click()
  const profile = page.getByRole('region', { name: 'Kundeprofil' })
  await expect(profile).toContainText('Ønsker kontakt etter sommeren.')
  await expect(profile).toContainText('15.09.2027')
})

test('parallel specialist needs can be assigned and resolved without becoming booked meetings', async ({
  page,
}, testInfo) => {
  await service(page, 'Nettside for håndverkere')
  await service(page, 'AI-resepsjonist')
  await navigate(page, 'Kunder')
  await page
    .locator('.customer-next-card')
    .getByRole('button', { name: 'Oppfølging', exact: true })
    .click()
  const card = page.getByRole('dialog', { name: 'Fjord & Form', exact: true })
  const referrals = card.getByRole('region', { name: 'Spesialistoppfølging', exact: true })
  await referrals.getByText('Be om spesialist', { exact: true }).click()
  for (const [name, need] of [
    ['Nettside for håndverkere', 'Trenger en ny nettside'],
    ['AI-resepsjonist', 'Vil svare raskere på nye henvendelser'],
  ]) {
    await referrals.getByLabel('Tjeneste', { exact: true }).selectOption({ label: name })
    await referrals.getByLabel('Hva ønsker kunden å oppnå?').fill(need)
    await referrals
      .getByLabel('Hva må spesialisten avklare?')
      .fill('Avklar omfang og systemer som brukes.')
    await referrals.getByLabel('Ønsket tidspunkt').fill('2027-09-20T13:00')
    await referrals.getByRole('button', { name: 'Send til spesialistfordeling' }).click()
    await expect(referrals.getByRole('status')).toContainText('Sendt til lederens fordeling')
  }
  await expect(referrals.locator('article')).toHaveCount(2)
  await referrals.getByText('Be om spesialist', { exact: true }).click()
  await referrals.scrollIntoViewIfNeeded()
  await page.screenshot({ path: testInfo.outputPath('specialist-customer.png'), fullPage: true })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await card.getByRole('button', { name: 'Lukk', exact: true }).click()
  await navigate(page, 'Oppfølging')
  const inbox = page.getByRole('region', { name: 'Spesialistfordeling', exact: true })
  const referral = inbox.locator('article').filter({ hasText: 'Nettside for håndverkere' })
  await referral.getByText('Fordel eller avslutt', { exact: true }).click()
  await referral.getByLabel('Ansvarlig spesialist').selectOption('demo-seller')
  await referral.getByRole('button', { name: 'Tildel spesialist' }).click()
  await expect(referral).toContainText('Tildelt spesialist')
  await referral.getByText('Fordel eller avslutt', { exact: true }).click()
  await referral
    .getByLabel('Resultat / beskjed til selger')
    .fill('Behovet er gjennomgått, selger følger opp.')
  await referral.getByRole('button', { name: 'Fullfør forespørsel' }).click()
  await expect(inbox.locator('article')).toHaveCount(1)
  await inbox.getByLabel('Vis også avsluttede forespørsler').check()
  await expect(inbox.locator('article')).toHaveCount(2)
  await expect(referral).toContainText('Fullført')
  await page.screenshot({ path: testInfo.outputPath('specialist-inbox.png'), fullPage: true })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('industry suggestions are bounded by active catalog and do not invent services', async () => {
  const catalog = [
    { id: '1', name: 'Nettside', category: 'Web', active: true },
    { id: '2', name: 'AI-resepsjonist', category: 'AI', active: true },
    { id: '3', name: 'Nettside gammel', category: 'Web', active: false },
    { id: '4', name: 'AI agency', category: 'AI', active: true },
  ] as CatalogProduct[]
  const result = serviceSuggestions('Kiropraktorklinikk', catalog)
  expect(result.flatMap((r) => r.services.map((service) => service.id))).toEqual(['1', '2', '4'])
  expect(result[1].tip).toContain('Unngå å samle helseopplysninger')
  expect(serviceSuggestions('', catalog)).toEqual([])
  expect(serviceSuggestions('Kiropraktor', [])).toEqual([])
})

test('three website plans share one question without hiding other needs', async ({
  page,
}, testInfo) => {
  const plans = ['Nettside Bedrift', 'Nettside Pluss', 'Nettside Start']
  for (const name of [...plans, 'AI-resepsjonist']) await service(page, name)
  await navigate(page, 'Kunder')
  const desk = page.locator('.rd-grid')
  await desk.getByText('Bransjeforslag', { exact: true }).click()
  const panel = desk.getByRole('region', { name: 'Tjenesteforslag' })
  await expect(panel.locator('article')).toHaveCount(2)
  await expect(panel.getByText(/Hvordan finner nye kunder eksempler/)).toHaveCount(1)
  const website = panel.locator('article').filter({ hasText: 'Nettside og kontakt' })
  await panel.screenshot({ path: testInfo.outputPath('behov.png') })
  await website.getByText(/Se aktuelle tjenester/).click()
  await expect(website.getByText('Vekstpakke · Nettside', { exact: true })).toBeVisible()
  for (const name of plans) await expect(website.getByText(name, { exact: true })).toBeVisible()
  await panel.getByText('Se aktuelle tjenester (1)').click()
  await expect(panel.getByText('AI-resepsjonist', { exact: true })).toBeVisible()
  const workshop = serviceSuggestions(
    'Reparasjon og vedlikehold av motorvogner',
    plans.map((name) => ({ name, active: true })) as CatalogProduct[],
  )
  expect(workshop).toHaveLength(1)
  expect(workshop[0].question).toContain('verkstedtime')
})
