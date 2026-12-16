import { test, expect, type Page } from '@playwright/test'

test.use({ timezoneId: 'Europe/Oslo' })

async function navigate(page: Page, name: string) {
  const menu = page.getByRole('button', { name: 'Åpne meny' })
  if (await menu.isVisible()) await menu.click()
  await page.getByRole('navigation').getByRole('button', { name, exact: true }).click()
}
test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Åpne demonstrasjon' }).click()
})

test('customer opens without flashing queue filters and all card actions fit', async ({
  page,
}, testInfo) => {
  // Observe intermediate renders as well as the final screen: a final screenshot misses a flash.
  await page.evaluate(() => {
    const flashes: string[] = []
    Object.assign(window, { customerQueueFlashes: flashes })
    new MutationObserver(() => {
      const filters = document.querySelector('.cq-shell [aria-label="Filtrer ringelister"]')
      if (filters && filters.getBoundingClientRect().height > 0) flashes.push('visible')
    }).observe(document.body, { subtree: true, childList: true, attributes: true })
  })
  await navigate(page, 'Kunder')
  const next = page.locator('.customer-next-card')
  await expect(next.getByRole('heading', { name: 'Fjord & Form' })).toBeVisible()
  expect(
    await page.evaluate(
      () => (window as unknown as { customerQueueFlashes: string[] }).customerQueueFlashes,
    ),
  ).toEqual([])
  await next.getByRole('button', { name: 'Oppfølging', exact: true }).click()
  const card = page.getByRole('dialog', { name: 'Fjord & Form', exact: true })
  if (testInfo.project.name === 'desktop')
    expect((await card.boundingBox())!.width).toBeGreaterThanOrEqual(640)
  for (const name of ['Oppfølging', 'Legg inn bestilling', 'Registrer avtale']) {
    const button = card.locator('.detail-actions').getByRole('button', { name, exact: true })
    await button.scrollIntoViewIfNeeded()
    await expect(button).toBeInViewport()
    const bounds = await button.boundingBox()
    const dialogBounds = await card.boundingBox()
    expect(bounds!.x).toBeGreaterThanOrEqual(dialogBounds!.x)
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(dialogBounds!.x + dialogBounds!.width)
  }
  expect(await card.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
  await page.screenshot({ path: testInfo.outputPath('customer-actions.png') })
  await card
    .locator('.detail-actions')
    .getByRole('button', { name: 'Registrer avtale', exact: true })
    .click()
  await expect(page.getByRole('dialog', { name: 'Registrer avtale', exact: true })).toBeVisible()
})
test('next customer records rejection reason and retains the full directory', async ({ page }) => {
  await navigate(page, 'Kunder')
  const next = page.locator('.customer-next-card')
  await expect(next.getByRole('heading', { name: 'Fjord & Form' })).toBeVisible()
  await next.getByRole('button', { name: 'Simuler oppringing' }).click()
  await next.getByRole('button', { name: 'Nei / avslag', exact: true }).click()
  await next.getByRole('button', { name: 'Lagre og vis neste kontakt' }).click()
  await expect(next.getByLabel('Avslagsårsak')).toBeVisible()
  await next.getByLabel('Avslagsårsak').selectOption('price')
  await next.getByLabel('Samtalenotat').fill('Ønsker rimeligere løsning.')
  await page.getByRole('button', { name: 'Full liste', exact: true }).click()
  await page.getByRole('button', { name: 'Ringemodus', exact: true }).click()
  await expect(next.getByLabel('Samtalenotat')).toHaveValue('Ønsker rimeligere løsning.')
  await next.getByRole('button', { name: 'Lagre og vis neste kontakt' }).click()
  await expect(next.getByRole('heading', { name: 'Nordlys Elektro' })).toBeVisible()
  await page.getByRole('button', { name: 'Full liste', exact: true }).click()
  await page.locator('.customer-row').filter({ hasText: 'Fjord & Form' }).click()
  await expect(page.getByRole('region', { name: 'Kundeprofil' })).toContainText(
    'Ønsker rimeligere løsning.',
  )
  await navigate(page, 'Min statistikk')
  await expect(page.getByRole('region', { name: 'Avslagsårsaker' })).toContainText('For dyrt: 1')
})
test('quick follow-up appears in agenda and marks the customer yellow', async ({ page }) => {
  await navigate(page, 'Kunder')
  await page
    .locator('.customer-next-card')
    .getByRole('button', { name: 'Oppfølging', exact: true })
    .click()
  const card = page.getByRole('dialog', { name: 'Fjord & Form', exact: true })
  await card.getByLabel('Hva skal gjøres?').fill('Avklar nettsidebehov')
  await card.getByLabel('Tidspunkt (norsk tid)').fill('2027-01-15T14:30')
  await card.getByRole('button', { name: 'Lagre oppfølging', exact: true }).click()
  await expect(card.getByLabel('Oppfølgingskunde')).toContainText('Avklar nettsidebehov')
  await card.getByRole('button', { name: 'Lukk', exact: true }).click()
  await expect(page.locator('.customer-next-card').getByLabel('Oppfølgingskunde')).toBeVisible()
  await page.getByRole('button', { name: 'Dagens kalender', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Dagens kalender' })).toBeVisible()
})
test('leader package prices feed the payment choices and save only an order draft', async ({
  page,
}, testInfo) => {
  await navigate(page, 'Tjenester og priser')
  await page.getByRole('button', { name: 'Ny tjeneste', exact: true }).click()
  const form = page.getByRole('dialog', { name: 'Ny tjeneste' })
  await form.getByLabel('Tjenestenavn').fill('Nettside testpakke')
  await form.getByLabel('Beskrivelse').fill('Fem sider og kontaktskjema.')
  await form.getByLabel('Nettsidens totalpris i kroner').fill('17500')
  await form.getByLabel('Fast vedlikehold per måned i kroner').fill('499')
  await form.getByLabel('6 måneder', { exact: true }).uncheck()
  await form.getByRole('button', { name: 'Lagre tjeneste' }).click()
  await expect(form).not.toBeVisible()
  await navigate(page, 'Kunder')
  await page
    .locator('.customer-next-card')
    .getByRole('button', { name: 'Legg inn bestilling' })
    .click()
  const calculator = page.locator('.service-calculator')
  await expect(calculator.getByLabel('Kunde', { exact: true })).toHaveValue('1')
  await calculator.getByRole('button', { name: /Nettside testpakke/ }).click()
  await calculator.getByLabel('Om Nettside testpakke').click()
  await expect(calculator).toContainText('Fem sider og kontaktskjema.')
  await expect(calculator.getByRole('radio', { name: /^6 måneder/ })).toHaveCount(0)
  await expect(calculator.getByRole('region', { name: 'Pakkepris' })).toContainText(/17.500/)
  await expect(calculator.getByRole('region', { name: 'Pakkepris' })).toContainText('499')
  await page.screenshot({ path: testInfo.outputPath('service-calculator.png'), fullPage: true })
  await calculator.getByRole('button', { name: 'Lagre bestillingsutkast' }).click()
  const detail = page.getByRole('dialog', { name: 'Ordredetaljer' })
  await expect(detail.locator('.commerce-status')).toHaveText('Utkast')
  await expect(detail).toContainText(/17.500/)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('calendar counts down from sixty minutes and removes completed follow-ups', async ({
  page,
}, testInfo) => {
  await page.clock.install({ time: new Date('2026-12-02T08:00:00Z') })
  await page.reload()
  await page.getByRole('button', { name: 'Åpne demonstrasjon' }).click()
  const trigger = page.getByRole('button', { name: 'Dagens kalender', exact: true })
  await expect(trigger).not.toContainText('Teammøte om')
  await navigate(page, 'Teammøter')
  await page.getByRole('button', { name: 'Nytt teammøte', exact: true }).click()
  const meeting = page.getByRole('dialog', { name: 'Nytt teammøte', exact: true })
  await meeting.getByLabel('Tittel', { exact: true }).fill('Intern salgsøkt')
  await meeting.getByLabel('Start (norsk tid)').fill('2026-12-03T10:00')
  await meeting.getByLabel('Slutt (norsk tid)').fill('2026-12-03T11:00')
  await meeting.getByRole('button', { name: 'Lagre teammøte' }).click()
  // Advance to one hour before the internal meeting, not a historical customer booking.
  await page.clock.setSystemTime(new Date('2026-12-03T08:00:00Z'))
  await page.clock.runFor(15000)
  await expect(trigger).toContainText('Teammøte om 60 min')
  await navigate(page, 'Kunder')
  await page
    .locator('.customer-next-card')
    .getByRole('button', { name: 'Oppfølging', exact: true })
    .click()
  const card = page.getByRole('dialog', { name: 'Fjord & Form', exact: true })
  await card.getByLabel('Hva skal gjøres?').fill('Send sidekart')
  await card.getByLabel('Tidspunkt (norsk tid)').fill('2026-12-03T11:30')
  await card.getByRole('button', { name: 'Lagre oppfølging', exact: true }).click()
  await card.getByRole('button', { name: 'Lukk', exact: true }).click()
  await trigger.click()
  const agenda = page.getByRole('dialog', { name: 'Dagens kalender' })
  await expect(agenda).toContainText('1 oppfølginger gjenstår i dag')
  await expect(agenda).toContainText('Intern salgsøkt')
  await agenda.getByRole('button', { name: /Send sidekart/ }).click()
  await expect(page.getByRole('region', { name: 'Kundeprofil' })).toContainText('Send sidekart')
  await page.getByRole('button', { name: 'Fullfør Send sidekart' }).click()
  await trigger.click()
  await expect(agenda).toContainText('0 oppfølginger gjenstår i dag')
  await page.screenshot({ path: testInfo.outputPath('calendar-reminder.png'), fullPage: true })
})
