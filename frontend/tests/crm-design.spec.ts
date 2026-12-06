import { expect, test } from '@playwright/test'

// Visual regression coverage for every navigation destination. Existing workflow
// suites separately exercise permissions, persistence and domain actions.
test('all CRM workspaces stay usable in both themes and screen sizes', async ({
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
    await page.getByRole('navigation').getByTitle(name, { exact: true }).click()
    await expect(page.getByRole('heading', { name, exact: true }).first()).toBeVisible()
    await expect(page.getByText('Åpner arbeidsområdet…')).toHaveCount(0)
  }
  const views = [
    'Oversikt',
    'Min statistikk',
    'Ringeliste',
    'Ringekøer',
    'Kunder',
    'Kart',
    'Avtaler',
    'Tjenester og priser',
    'Kalender',
    'Finn bedrifter',
    'Møter',
    'Salgsarkiv',
    'Prosjekter',
    'Oppfølging',
    'Rapporter',
    'Innstillinger',
  ]
  for (const theme of ['dark', 'light']) {
    if (theme === 'light') {
      await navigate('Innstillinger')
      await page.getByRole('button', { name: 'Lyst', exact: true }).click()
    }
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
    for (const [index, view] of views.entries()) {
      await navigate(view)
      await expect
        .poll(async () => page.evaluate(() => document.documentElement.scrollWidth), {
          message: `${view} ${theme} overflows the viewport`,
        })
        .toBeLessThanOrEqual(page.viewportSize()!.width)
      await page.screenshot({
        path: info.outputPath(`${theme}-${index}.png`),
        fullPage: true,
        scale: 'css',
      })
    }
  }
  if (isMobile) {
    await page.setViewportSize({ width: 320, height: 740 })
    for (const view of ['Kunder', 'Avtaler', 'Kalender', 'Innstillinger']) {
      await navigate(view)
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
        `${view} at 320px`,
      ).toBeLessThanOrEqual(320)
    }
  }
})
