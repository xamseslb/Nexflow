import { test, expect } from '@playwright/test'
import { discountSavings, validDiscount } from '../src/lib/discounts'

test('discount updates payment choices and survives saving and editing', async ({ page }, info) => {
  test.slow() // Complete create, compare, save, reopen and edit workflow on both viewports.
  await page.goto('/')
  await page.getByRole('button', { name: 'Åpne demonstrasjon' }).click()
  const menu = page.getByRole('button', { name: 'Åpne meny' })
  async function navigate(name: string) {
    if (await menu.isVisible()) await menu.click()
    await page.getByRole('navigation').getByRole('button', { name, exact: true }).click()
  }
  await navigate('Tjenester og priser')
  await page.getByRole('button', { name: 'Ny tjeneste', exact: true }).click()
  const form = page.getByRole('dialog', { name: 'Ny tjeneste' })
  await form.getByLabel('Tjenestenavn').fill('Nettside rabattest')
  await form.getByLabel('Nettsidens totalpris i kroner').fill('30000')
  await form.getByLabel('Fast vedlikehold per måned i kroner').fill('499')
  await form.getByRole('button', { name: 'Lagre tjeneste' }).click()
  await navigate('Kunder')
  await page
    .locator('.customer-next-card')
    .getByRole('button', { name: 'Legg inn bestilling' })
    .click()
  const calculator = page.locator('.service-calculator')
  await calculator.getByRole('button', { name: /Nettside rabattest/ }).click()
  const discount = calculator.getByRole('region', { name: 'Rabatt på nettsiden' })
  const options = calculator.getByRole('group', { name: 'Velg betalingsmåte' })
  const plan = calculator.getByRole('region', { name: 'Betalingsplan' })
  await discount.getByRole('button', { name: '10 %', exact: true }).click()
  await expect(discount).toContainText('27 000')
  await expect(discount).toContainText('3 000')
  for (const [months, amount] of [
    [6, '4 999'],
    [12, '2 749'],
    [24, '1 624'],
  ] as const) {
    await options.getByRole('radio', { name: new RegExp(`${months} måneder`) }).check()
    await expect(plan).toContainText(amount)
    await expect(plan).toContainText('Deretter 499')
  }
  await options.getByRole('radio', { name: /12 måneder/ }).check()
  await discount.getByLabel('Valgfri rabatt (%)').fill('17')
  await expect(plan).toContainText('2 574')
  await discount.getByRole('button', { name: 'Ingen rabatt', exact: true }).click()
  await expect(plan).toContainText('2 999')
  for (const invalid of ['4', '100', '5.5', '']) {
    await discount.getByLabel('Valgfri rabatt (%)').fill(invalid)
    await expect(discount.getByRole('alert')).toBeVisible()
    await expect(calculator.getByRole('button', { name: 'Lagre bestillingsutkast' })).toBeDisabled()
  }
  await discount.getByRole('button', { name: '10 %', exact: true }).click()
  await discount.getByLabel('Kampanje eller årsak (valgfritt)').fill('Desemberkampanje')
  await discount.scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('discount-dark.png') })
  if (await menu.isVisible()) await menu.click()
  await page.getByRole('button', { name: 'Bytt til lyst tema' }).click()
  const closeMenu = page.getByRole('button', { name: 'Lukk meny', exact: true })
  if (await closeMenu.isVisible()) await page.keyboard.press('Escape')
  await discount.scrollIntoViewIfNeeded()
  await discount.screenshot({ path: info.outputPath('discount-light.png') })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await calculator.getByRole('button', { name: 'Lagre bestillingsutkast' }).click()
  const detail = page.getByRole('dialog', { name: 'Ordredetaljer' })
  await expect(detail).toContainText('Rabatt 10 %')
  await expect(detail).toContainText('Desemberkampanje')
  await expect(detail.getByRole('region', { name: 'Betalingsplan' })).toContainText('2 749')
  await detail.getByRole('button', { name: 'Endre utkast', exact: true }).click()
  await expect(detail.getByLabel('Valgfri rabatt (%)')).toHaveValue('10')
  await detail.getByLabel('Internt notat', { exact: true }).fill('Rabatten er avtalt')
  await detail.getByRole('button', { name: 'Lagre utkast', exact: true }).click()
  await expect(detail.getByRole('region', { name: 'Betalingsplan' })).toContainText('2 749')
  await detail.getByRole('button', { name: 'Endre utkast', exact: true }).click()
  await detail.getByRole('button', { name: '20 %', exact: true }).click()
  await detail.getByRole('button', { name: 'Lagre utkast', exact: true }).click()
  await expect(detail.getByRole('region', { name: 'Betalingsplan' })).toContainText('2 499')
  await expect(detail).toContainText('Rabatt 20 %')
  await expect(detail.locator('.commerce-detail-items li')).toHaveCount(2)
  await detail.getByRole('button', { name: 'Lukk', exact: true }).click()
  await page
    .getByRole('button', { name: /Åpne ordre/ })
    .first()
    .click()
  await expect(detail).toContainText('Rabatt 20 %')
  await expect(detail).toContainText('Desemberkampanje')
})

test('discount rounding and accepted percentages match the API contract', () => {
  expect(discountSavings(3000000, 10)).toBe(300000)
  expect(discountSavings(10001, 17)).toBe(1700)
  expect(discountSavings(25, 10)).toBe(3)
  for (const percent of [0, 5, 17, 99]) expect(validDiscount(percent)).toBe(true)
  for (const percent of [-1, 1, 4, 5.5, 100, NaN]) expect(validDiscount(percent)).toBe(false)
})
