import { goToWorkspace } from './workspace-navigation'
import { expect, test, type Page } from '@playwright/test'
import { addDays, osloDay, osloInputToIso, periodRange } from '../src/components/activity/dates'

async function go(page: Page, label: string) {
  await goToWorkspace(page, label)
}

test('Oslo wall clock conversion does not depend on the browser timezone', () => {
  expect(osloInputToIso('2026-01-15T10:30')).toBe('2026-01-15T09:30:00.000Z')
  expect(osloInputToIso('2026-07-15T10:30')).toBe('2026-07-15T08:30:00.000Z')
  expect(() => osloInputToIso('2026-03-29T02:30')).toThrow('sommertid')
  expect(osloInputToIso('2026-10-25T02:30')).toBe('2026-10-25T01:30:00.000Z')
  expect(periodRange('2026-12-01', 'week')).toEqual({ start: '2026-11-30', end: '2026-12-06' })
})

test('calendar creates a shared followup and retains it across navigation', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Åpne demonstrasjon' }).click()
  await go(page, 'Kalender')
  const calendar = page.getByRole('region', { name: 'Kalender', exact: true })
  await calendar.getByRole('button', { name: 'Ny oppfølging' }).click()
  const form = page.getByRole('dialog', { name: 'Ny oppfølging', exact: true })
  await form.getByRole('combobox', { name: 'Kunde', exact: true }).selectOption('1')
  await form.getByLabel('Tittel', { exact: true }).fill('Avklar leveransen')
  await form.getByLabel('Dato og klokkeslett i Oslo').fill(`${addDays(osloDay(), 3)}T10:30`)
  await form
    .getByLabel('Notat', { exact: true })
    .fill('Bekreft avtalt tidspunkt med kontaktpersonen.')
  await form.getByRole('button', { name: 'Lagre oppfølging' }).click()
  await expect(form).toHaveCount(0)
  await expect(
    calendar.locator('.activity-event').filter({ hasText: 'Avklar leveransen' }),
  ).toContainText('10:30')
  await go(page, 'Oppfølging')
  await expect(
    page.locator('.task-list').getByText('Avklar leveransen', { exact: true }),
  ).toBeVisible()
  await go(page, 'Kalender')
  await calendar.getByRole('button', { name: 'Liste', exact: true }).click()
  // A month boundary is possible between today and the new task; choose its date explicitly.
  await calendar.getByLabel('Velg dato').fill(addDays(osloDay(), 3))
  await calendar.locator('.activity-event').filter({ hasText: 'Avklar leveransen' }).click()
  const detail = page.getByRole('dialog', { name: 'Avklar leveransen' })
  await expect(detail).toContainText('Bekreft avtalt tidspunkt')
  await detail.getByRole('button', { name: 'Fullfør oppfølging' }).click()
  await expect(detail).toHaveCount(0)
  await expect(
    calendar.locator('.activity-event').filter({ hasText: 'Avklar leveransen' }),
  ).toHaveClass(/is-done/)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('calendar views, filters and date navigation remain keyboard reachable', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Åpne demonstrasjon' }).click()
  await go(page, 'Kalender')
  const calendar = page.getByRole('region', { name: 'Kalender', exact: true })
  await calendar.getByLabel('Velg dato').fill('2027-02-15')
  await calendar.getByRole('button', { name: 'Uke', exact: true }).click()
  await expect(calendar.locator('.activity-week > section')).toHaveCount(7)
  await calendar.getByRole('button', { name: 'Neste periode', exact: true }).click()
  await expect(calendar.getByLabel('Velg dato')).toHaveValue('2027-02-22')
  await calendar.getByRole('combobox', { name: 'Avtaletype', exact: true }).selectOption('callback')
  await calendar.getByRole('button', { name: 'Dag', exact: true }).focus()
  await page.keyboard.press('Enter')
  await expect(calendar.locator('.activity-agenda > section')).toHaveCount(1)
  await calendar.getByRole('button', { name: 'Måned', exact: true }).click()
  await expect(calendar.locator('.activity-day')).toHaveCount(28)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('personal statistics keeps chart period independent and labels manual measurements', async ({
  page,
}, testInfo) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Åpne demonstrasjon' }).click()
  await go(page, 'Min statistikk')
  const stats = page.getByRole('region', { name: 'Statistikk', exact: true })
  await expect(stats.getByText('Fiktive eksempeldata', { exact: false })).toBeVisible()
  await expect(stats.getByRole('heading', { name: 'Råd fra CRM-aktivitet' })).toBeVisible()
  const graphs = stats.getByRole('region', { name: 'Aktivitetsgrafer' })
  await expect(graphs.getByRole('button', { name: 'Klokkeslett', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await graphs.getByLabel('Dato i grafperioden').fill('2027-01-15')
  await stats
    .getByRole('group', { name: 'Statistikkperiode', exact: true })
    .getByRole('button', { name: 'Dag', exact: true })
    .click()
  await expect(graphs.getByLabel('Dato i grafperioden')).toHaveValue('2027-01-15')
  await expect(
    graphs
      .getByRole('group', { name: 'Grafperiode', exact: true })
      .getByRole('button', { name: 'Uke', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true')
  await graphs.getByText('Vis ringeforsøk i tabell', { exact: true }).click()
  await expect(graphs.locator('.activity-data-details').first().locator('tbody tr')).toHaveCount(24)
  await graphs.getByRole('button', { name: 'Dager', exact: true }).click()
  await expect(graphs.locator('.activity-data-details').first().locator('tbody tr')).toHaveCount(7)
  await expect(graphs.getByRole('heading', { name: 'Manuelt målt samtaletid' })).toBeVisible()
  await expect(
    graphs.getByText('Ingen målt samtaletid i perioden.', { exact: false }),
  ).toBeVisible()
  await stats.getByRole('button', { name: 'Ledertavle', exact: true }).click()
  await expect(stats.getByRole('columnheader', { name: 'Medarbeider' })).toBeVisible()
  await stats.getByRole('button', { name: 'Ringeforsøk', exact: true }).click()
  await expect(
    stats.getByRole('columnheader', { name: 'Ringeforsøk', exact: true }),
  ).toHaveAttribute('aria-sort', 'descending')
  await page.screenshot({ path: testInfo.outputPath('statistics-leaderboard.png'), fullPage: true })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})
