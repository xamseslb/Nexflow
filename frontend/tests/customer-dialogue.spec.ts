import { test, expect, type Page } from '@playwright/test'

async function navigate(page: Page, name: string) {
  const menu = page.getByRole('button', { name: 'Åpne meny' })
  if (await menu.isVisible()) await menu.click()
  await expect(
    page.getByRole('navigation').getByRole('button', { name: 'Samtaler innboks' }),
  ).toHaveCount(0)
  await page.getByRole('navigation').getByRole('button', { name, exact: true }).click()
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Åpne demonstrasjon' }).click()
})

test('customer notes and follow-ups stay with the customer across lead card and directory', async ({
  page,
}) => {
  await page.getByRole('button', { name: /Fjord & Form/ }).click()
  const card = page.getByRole('dialog', { name: 'Fjord & Form' })
  await card.getByLabel('Nytt kundenotat').fill('Kunden ønsker fem sider. Logo kommer fredag.')
  await card.getByRole('button', { name: 'Lagre notat', exact: true }).click()
  await expect(card.getByRole('status')).toContainText('Notatet er lagret')
  await card.getByText('Ny oppfølging', { exact: true }).click()
  await card.getByLabel('Hva skal gjøres?').fill('Hent logo fra kunden')
  const due = new Date(Date.now() + 86400000 * 3).toISOString().slice(0, 10) + 'T14:30'
  await card.getByLabel('Tidspunkt (norsk tid)').fill(due)
  await card.getByRole('button', { name: 'Lagre oppfølging', exact: true }).click()
  await expect(card.locator('.customer-dialogue-task')).toContainText('14:30')
  await card.getByRole('button', { name: 'Lukk', exact: true }).click()
  await navigate(page, 'Kunder')
  await page.getByRole('button', { name: 'Full liste', exact: true }).click()
  await page.getByRole('button', { name: /F Fjord & Form/ }).click()
  const customer = page.getByRole('region', { name: 'Kundeprofil' })
  await expect(customer).toContainText('Kunden ønsker fem sider. Logo kommer fredag.')
  await expect(customer.locator('.customer-dialogue-task')).toContainText('Hent logo fra kunden')
  await customer.getByRole('button', { name: 'Fullfør Hent logo fra kunden' }).click()
  await customer.getByRole('button', { name: 'Åpne leadkort' }).click()
  await expect(card).toContainText('Ingen oppfølging planlagt.')
  await expect(card).toContainText('Kunden ønsker fem sider. Logo kommer fredag.')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('agreement conversation can be recorded without leaving the lead card', async ({ page }) => {
  await page.getByRole('button', { name: /Fjord & Form/ }).click()
  const card = page.getByRole('dialog', { name: 'Fjord & Form' })
  await card.getByText('Avtaler og kundedialog', { exact: true }).click()
  await card.locator('.commerce-customer-order').click()
  await card.getByText('Notater og kundesvar', { exact: true }).click()
  await card.getByLabel('Registrer i historikken').selectOption('internal')
  await card.getByLabel('Notat', { exact: true }).fill('Avklart sidekart med kunden')
  await card.getByRole('button', { name: 'Lagre i historikken' }).click()
  await expect(card.getByLabel('Meldingshistorikk')).toContainText('Avklart sidekart med kunden')
  await card.getByRole('button', { name: 'Tilbake til kundens avtaler' }).click()
  await expect(card.getByRole('button', { name: 'Simuler samtale' })).toBeVisible()
})
