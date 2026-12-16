import { test, expect } from '@playwright/test'

test('package selection keeps the price readable across search, themes and screen sizes', async ({
  page,
  isMobile,
}, info) => {
  test.slow()
  if (!isMobile) await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Åpne demonstrasjon' }).click()
  async function navigate(name: string) {
    const menu = page.getByRole('button', { name: 'Åpne meny' })
    if (await menu.isVisible()) await menu.click()
    await page.getByRole('navigation').getByRole('button', { name, exact: true }).click()
  }
  await navigate('Tjenester og priser')
  for (const [name, price, maintenance] of [
    ['Nettside Start', '15000', '299'],
    ['Nettside Bedrift', '30000', '499'],
    ['Nettside Pluss', '45000', '799'],
  ]) {
    await page.getByRole('button', { name: 'Ny tjeneste', exact: true }).click()
    const form = page.getByRole('dialog', { name: 'Ny tjeneste' })
    await form.getByLabel('Tjenestenavn').fill(name)
    await form
      .getByLabel('Beskrivelse', { exact: true })
      .fill(
        'Profesjonell nettside med kontaktskjema. Vedlikehold inkluderer oppdateringer, sikkerhetskopi og teknisk tilsyn.',
      )
    await form.getByLabel('Nettsidens totalpris i kroner').fill(price)
    await form.getByLabel('Fast vedlikehold per måned i kroner').fill(maintenance)
    await form.getByRole('button', { name: 'Lagre tjeneste' }).click()
    await expect(form).not.toBeVisible()
  }
  await navigate('Kunder')
  await page
    .locator('.customer-next-card')
    .getByRole('button', { name: 'Legg inn bestilling' })
    .click()
  const builder = page.locator('.package-builder')
  const summary = builder.getByRole('region', { name: 'Pakkepris', exact: true })
  await builder.getByRole('button', { name: /Nettside Bedrift/ }).click()
  await expect(summary).toContainText('30 000')
  await expect(builder.locator('.calculator-info[open]')).toHaveCount(0)
  await builder.getByLabel('Finn pakke').fill('ingen pakke finnes')
  await expect(builder.getByRole('status')).toContainText('Ingen pakker matcher')
  await expect(summary).toContainText('Nettside Bedrift')
  await builder.getByRole('button', { name: 'Vis alle pakker' }).click()
  await builder.getByRole('button', { name: '10 %', exact: true }).click()
  await builder.getByRole('radio', { name: /12 måneder/ }).check()
  await expect(summary).toContainText('2 749')
  await expect(summary).toContainText('27 000')
  const payment = builder.getByRole('group', { name: 'Velg betalingsmåte' })
  await payment.scrollIntoViewIfNeeded()
  if (isMobile) {
    const bar = builder.locator('.builder-mobile-total')
    await expect(bar).toBeVisible()
    await expect(bar).toContainText('2 749')
    await bar.getByRole('button', { name: 'Se oversikt' }).click()
    await expect(summary).toBeFocused()
  } else {
    await expect(summary).toBeInViewport()
    const box = await summary.boundingBox()
    expect(box!.x).toBeGreaterThan((await payment.boundingBox())!.x)
  }
  await page.screenshot({ path: info.outputPath('package-payment-dark.png') })
  await builder.locator('.calculator-intro').scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('package-selection-dark.png') })
  await page.getByRole('button', { name: 'Bytt til lyst tema' }).click()
  await builder.locator('.calculator-intro').scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('package-selection-light.png') })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  if (isMobile) {
    await page.setViewportSize({ width: 320, height: 740 })
    await payment.scrollIntoViewIfNeeded()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: info.outputPath('package-narrow-light.png') })
  }
})
