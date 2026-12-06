import { test, expect, type Page } from '@playwright/test'
import { installmentPlan } from '../src/lib/installments'

async function navigate(page: Page, name: string) {
  const menu = page.getByRole('button', { name: 'Åpne meny' })
  if (await menu.isVisible()) await menu.click()
  await page.getByRole('navigation').getByRole('button', { name, exact: true }).click()
}

test('installments retain the exact price, separate subscriptions and survive reopening', async ({
  page,
}, info) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Åpne demonstrasjon' }).click()
  await navigate(page, 'Tjenester og priser')
  await page.getByRole('button', { name: 'Ny tjeneste', exact: true }).click()
  const form = page.getByRole('dialog', { name: 'Ny tjeneste' })
  await form.getByLabel('Tjenestenavn').fill('Nettside delbetaling')
  await form.getByLabel('Nettsidens totalpris i kroner').fill('30000')
  await form.getByLabel('Fast vedlikehold per måned i kroner').fill('499')
  await form.getByRole('button', { name: 'Lagre tjeneste' }).click()
  await navigate(page, 'Kunder')
  await page
    .locator('.customer-next-card')
    .getByRole('button', { name: 'Legg inn bestilling' })
    .click()
  const calculator = page.locator('.service-calculator')
  await calculator.getByRole('button', { name: /Nettside delbetaling/ }).click()
  const options = calculator.getByRole('group', { name: 'Velg betalingsmåte' })
  for (const [months, amount] of [
    [6, '5 499'],
    [12, '2 999'],
    [24, '1 749'],
  ] as const) {
    await options.getByRole('radio', { name: new RegExp(`${months} måneder`) }).check()
    await expect(calculator.getByRole('region', { name: 'Betalingsplan' })).toContainText(amount)
  }
  await options.getByRole('radio', { name: /Alt med én gang/ }).check()
  await expect(calculator.getByRole('region', { name: 'Betalingsplan' })).toContainText('30 000')
  await expect(calculator.getByRole('region', { name: 'Betalingsplan' })).toContainText('499')
  await options.getByRole('radio', { name: /12 måneder/ }).check()
  const plan = calculator.getByRole('region', { name: 'Betalingsplan' })
  await expect(plan).toContainText('2 999')
  await expect(plan).toContainText('Deretter 499')
  await options.scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('installments.png') })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await calculator.getByRole('button', { name: 'Lagre bestillingsutkast' }).click()
  const detail = page.getByRole('dialog', { name: 'Ordredetaljer' })
  await expect(detail.getByRole('region', { name: 'Betalingsplan' })).toContainText(
    'Delbetaling over 12 måneder',
  )
  await expect(detail.getByRole('region', { name: 'Betalingsplan' })).toContainText('30 000')
  await detail.getByRole('button', { name: 'Endre utkast', exact: true }).click()
  await expect(detail.getByRole('combobox', { name: 'Produkt 1', exact: true })).toBeVisible()
  await expect(detail.getByRole('combobox', { name: 'Produkt 2', exact: true })).toHaveCount(0)
  await expect(detail.getByLabel('Antall 1', { exact: true })).toHaveCount(0)
  await detail.getByLabel('Internt notat', { exact: true }).fill('Pakke kontrollert')
  await detail.getByRole('button', { name: 'Lagre utkast', exact: true }).click()
  await expect(detail.getByRole('region', { name: 'Betalingsplan' })).toContainText('2 999')
  await expect(detail.locator('.commerce-detail-items li')).toHaveCount(2)
  await detail.getByRole('button', { name: 'Lukk', exact: true }).click()
  await page
    .getByRole('button', { name: /Åpne ordre/ })
    .first()
    .click()
  await expect(
    page
      .getByRole('dialog', { name: 'Ordredetaljer' })
      .getByRole('region', { name: 'Betalingsplan' }),
  ).toContainText('Delbetaling over 12 måneder')
})

test('rounding preserves every øre for all payment terms', () => {
  for (const total of [1, 25, 10001, 2400000, 25000001, 5000000000000]) {
    for (const months of [1, 6, 12, 24]) {
      const p = installmentPlan(total, months)
      expect(p.regular * (months - 1) + p.last).toBe(total)
      expect(Number.isInteger(p.last)).toBe(true)
    }
  }
  expect(installmentPlan(10001, 6)).toMatchObject({ regular: 1666, last: 1671 })
  expect(() => installmentPlan(100, 36)).toThrow()
})
