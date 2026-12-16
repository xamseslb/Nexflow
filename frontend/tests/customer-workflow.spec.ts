import { expect, test } from '@playwright/test'
import { goToWorkspace } from './workspace-navigation'
import { addDays, osloDay } from '../src/components/activity/dates'

test('needs analysis follows the selected customer and is saved without changing prices', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Åpne demonstrasjon' }).click()
  await goToWorkspace(page, 'Tjenester og priser')
  await page.getByRole('button', { name: 'Ny tjeneste', exact: true }).click()
  const form = page.getByRole('dialog', { name: 'Ny tjeneste' })
  await form.getByLabel('Tjenestenavn').fill('Behovstest nettside')
  await form.getByLabel('Nettsidens totalpris i kroner').fill('30000')
  await form.getByLabel('Fast vedlikehold per måned i kroner').fill('499')
  await form.getByRole('button', { name: 'Lagre tjeneste' }).click()
  await expect(form).not.toBeVisible()
  await goToWorkspace(page, 'Kunder')
  await page
    .locator('.customer-next-card')
    .getByRole('button', { name: 'Legg inn bestilling' })
    .click()
  const builder = page.locator('.package-builder')
  await builder.locator('.needs-analysis summary').click()
  await builder.getByRole('button', { name: 'Flere bookinger', exact: true }).click()
  await builder.getByLabel('Kunde', { exact: true }).selectOption('2')
  await expect(
    builder.getByRole('button', { name: 'Flere bookinger', exact: true }),
  ).toHaveAttribute('aria-pressed', 'false')
  await builder.getByLabel('Kunde', { exact: true }).selectOption('1')
  await builder.getByRole('button', { name: 'Flere henvendelser', exact: true }).click()
  await builder.getByRole('button', { name: 'Neste spørsmål' }).click()
  await builder.getByRole('button', { name: 'Flere sider med tjenester', exact: true }).click()
  await builder.getByRole('button', { name: /Behovstest nettside/ }).click()
  await builder.getByRole('radio', { name: /12 måneder/ }).check()
  await expect(builder.getByRole('region', { name: 'Pakkepris', exact: true })).toContainText(
    '2 999',
  )
  await builder.getByRole('button', { name: 'Lagre bestillingsutkast', exact: true }).click()
  const order = page.getByRole('dialog', { name: 'Ordredetaljer' })
  await expect(order).toContainText('Behovsanalyse (oppgitt i samtalen)')
  await expect(order).toContainText('Flere henvendelser')
  await expect(order).not.toContainText('Flere bookinger')
  await expect(order).toContainText('30 000')
})

test('date popup opens the followup and rescheduling moves it without completing it', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Åpne demonstrasjon' }).click()
  await goToWorkspace(page, 'Oppfølging')
  const calendar = page.getByRole('region', { name: 'Kalender', exact: true })
  const day = addDays(osloDay(), 2)
  await calendar.getByRole('button', { name: 'Ny oppfølging' }).click()
  const form = page.getByRole('dialog', { name: 'Ny oppfølging', exact: true })
  await form.getByRole('combobox', { name: 'Kunde', exact: true }).selectOption('1')
  await form.getByLabel('Tittel', { exact: true }).fill('Flytt oppfølging')
  await form.getByLabel('Dato og klokkeslett i Oslo').fill(`${day}T10:30`)
  await form.getByRole('button', { name: 'Lagre oppfølging' }).click()
  await calendar.getByLabel('Velg dato').fill(day)
  await calendar
    .locator('.activity-day')
    .filter({ has: page.locator('.activity-event', { hasText: 'Flytt oppfølging' }) })
    .locator('.activity-day-number')
    .click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /Flytt oppfølging/ })
    .click()
  const detail = page.getByRole('dialog', { name: 'Flytt oppfølging' })
  await detail.getByRole('button', { name: 'Endre tidspunkt' }).click()
  await detail.getByLabel('Nytt tidspunkt (norsk tid)').fill(`${addDays(day, 1)}T14:00`)
  await detail.getByRole('button', { name: 'Lagre nytt tidspunkt' }).click()
  await expect(detail).not.toBeVisible()
  await calendar.getByLabel('Velg dato').fill(addDays(day, 1))
  const event = calendar.locator('.activity-event').filter({ hasText: 'Flytt oppfølging' })
  await expect(event).toContainText('14:00')
  await expect(event).not.toHaveClass(/is-done/)
})
