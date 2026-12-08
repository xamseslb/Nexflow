import { expect, test } from '@playwright/test'
import { goToWorkspace as go } from './workspace-navigation'

test('customer names, sales stages and history remain legible in both themes', async ({
  page,
}, testInfo) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Åpne demonstrasjon' }).click()
  const menu = page.getByRole('button', { name: 'Åpne meny' })
  if (await menu.isVisible()) await menu.click()
  await page.getByRole('navigation').getByRole('button', { name: 'Kunder', exact: true }).click()
  await page.getByRole('button', { name: 'Full liste', exact: true }).click()
  for (const theme of ['dark', 'light']) {
    if (theme === 'light') await page.getByRole('button', { name: 'Bytt til lyst tema' }).click()
    const name = page.locator('.customer-row strong').first()
    await expect(name).toBeVisible()
    async function checkContrast(selector: string) {
      const measure = () =>
        page.locator(selector).evaluateAll((nodes) =>
          nodes
            .filter((node) => node.getBoundingClientRect().height > 0)
            .map((node) => {
              const rgb = (color: string) => (color.match(/[\d.]+/g) || []).map(Number)
              const luminance = (color: number[]) =>
                color
                  .slice(0, 3)
                  .map((n) => n / 255)
                  .map((n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4))
                  .reduce((sum, n, i) => sum + n * [0.2126, 0.7152, 0.0722][i], 0)
              let ancestor: Element | null = node
              let background = [255, 255, 255]
              while (ancestor) {
                const color = rgb(getComputedStyle(ancestor).backgroundColor)
                if (color.length === 3 || color[3] === 1) {
                  background = color
                  break
                }
                ancestor = ancestor.parentElement
              }
              const fg = luminance(rgb(getComputedStyle(node).color)),
                bg = luminance(background)
              return {
                text: node.textContent?.slice(0, 50),
                ratio: (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05),
              }
            }),
        )
      // Theme colors transition briefly; inspect the settled palette rather than an animation frame.
      await expect
        .poll(
          async () => {
            const contrasts = await measure()
            return contrasts.length ? Math.min(...contrasts.map((item) => item.ratio)) : 0
          },
          { message: `${theme}: ${selector}` },
        )
        .toBeGreaterThanOrEqual(4.5)
    }
    await checkContrast('.customer-row strong')
    await page.locator('.customer-row').first().click()
    await checkContrast(
      '.customer-stage h3, .customer-stage p, .customer-stage label, .customer-columns h3, .customer-muted',
    )
    await page.screenshot({ path: testInfo.outputPath(`customer-${theme}.png`), fullPage: true })
    await page.getByRole('button', { name: 'Se ekte bedriftsoppslag' }).click()
    await checkContrast('[role="dialog"] .text-muted-foreground')
    await page.getByRole('dialog').getByRole('button', { name: 'Lukk' }).click()
    const back = page.locator('.customer-back')
    if (await back.isVisible()) await back.click()
  }
})

test('customer record links a completed call to a manual manager review', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Åpne demonstrasjon' }).click()
  await page.getByRole('button', { name: /Fjord & Form/ }).click()
  await page.getByRole('button', { name: 'Simuler samtale' }).click()
  await page.getByLabel('Samtalenotat').fill('Kunden ønsker tilbud på torsdag')
  await page.getByRole('button', { name: 'Svar', exact: true }).click()
  const menu = page.getByRole('button', { name: 'Åpne meny' })
  if (await menu.isVisible()) await menu.click()
  await page.getByRole('navigation').getByRole('button', { name: 'Kunder', exact: true }).click()
  await page.getByRole('button', { name: 'Full liste', exact: true }).click()
  await page.getByRole('textbox', { name: 'Søk i kunderegister' }).fill('Emma')
  await page
    .locator('.customer-index')
    .getByRole('button', { name: /Fjord & Form/ })
    .click()
  await page.getByRole('button', { name: 'Se ekte bedriftsoppslag' }).click()
  const example = page.getByRole('dialog', { name: 'Bouvet Norge AS' })
  await expect(example).toContainText('Per Gunnar Tronsli')
  await expect(example.getByRole('link', { name: 'www.bouvet.no' })).toBeVisible()
  await expect(example).toContainText('Årsregnskap 2025')
  await example.getByRole('button', { name: 'Lukk' }).click()
  const business = page.locator('.customer-detail details.business-facts')
  await business.locator('summary').click()
  await expect(
    business.locator('dl > div').filter({ hasText: 'Ansatte' }).locator('dd'),
  ).toHaveText('12')
  await expect(business).toContainText('Eksempeldata')
  await expect(
    page
      .getByRole('region', { name: 'Kundeprofil' })
      .getByText('Kunden ønsker tilbud på torsdag', { exact: true }),
  ).toBeVisible()
  await page.getByLabel('Velg neste salgstrinn').selectOption('6')
  await expect(page.getByText('Tilbud / forhandling · 6 av 8')).toBeVisible()
  await page.getByRole('button', { name: 'Flagg samtale' }).click()
  await page.getByLabel('Grunn til flagging').fill('Be leder gjennomgå oppfølgingen')
  await page.getByRole('button', { name: 'Send til leder' }).click()
  await page.getByRole('button', { name: 'Kvalitetskontroll' }).click()
  await page.getByRole('button', { name: 'Gjennomgå sak' }).click()
  await page.getByLabel('Ledervurdering').fill('Oppfølging avklart med selger')
  await page.getByRole('button', { name: 'Lagre vurdering' }).click()
  await expect(page.getByText('Ingen åpne saker.')).toBeVisible()
  await page.getByLabel('Kvalitetssaker').selectOption('true')
  await expect(page.getByText('Oppfølging avklart med selger', { exact: false })).toBeVisible()
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  ).toBeTruthy()
})

test('customer meeting history is retained without a booking page', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Åpne demonstrasjon' }).click()
  await go(page, 'Kunder')
  await page.getByRole('button', { name: 'Full liste', exact: true }).click()
  await page.locator('.customer-row').filter({ hasText: 'Vest Byggpartner' }).click()
  await expect(page.getByRole('region', { name: 'Kundeprofil' })).toContainText(
    'Tidligere kundemøter',
  )
  await expect(page.getByRole('button', { name: 'Book møte', exact: true })).toHaveCount(0)
})

test('project type is editable independently of the contact market', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Åpne demonstrasjon' }).click()
  const menu = page.getByRole('button', { name: 'Åpne meny' })
  if (await menu.isVisible()) await menu.click()
  await page
    .getByRole('navigation')
    .getByRole('button', { name: 'Prosjekter', exact: true })
    .click()
  await page.getByRole('button', { name: 'Endre prosjekttype for Digitale vekstpakker' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: 'Prosjekttype' }).fill('Fornyelse')
  await dialog.getByRole('button', { name: 'Lagre prosjekttype' }).click()
  const project = page.locator('.project-card').filter({ hasText: 'Digitale vekstpakker' })
  await expect(project).toContainText('Fornyelse')
  await expect(project).toContainText('B2B')
})
