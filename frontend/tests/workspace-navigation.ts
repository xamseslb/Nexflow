import { type Page } from '@playwright/test'

/** Keep exercising the original workflows through their new shared entrances. */
export async function goToWorkspace(page: Page, name: string) {
  const menu = page.getByRole('button', { name: 'Åpne meny' })
  if (await menu.isVisible()) await menu.click()
  const nav = page.getByRole('navigation')
  const direct = nav.getByRole('button', { name, exact: true })
  if (await direct.count()) {
    await direct.click()
    return
  }
  if (name === 'Kalender' || name.startsWith('Møter')) {
    await nav.getByRole('button', { name: 'Oppfølging', exact: true }).click()
    if (name.startsWith('Møter'))
      await page.getByRole('button', { name: 'Kundemøter', exact: true }).click()
  } else if (name === 'Salgsarkiv') {
    await nav.getByRole('button', { name: 'Avtaler', exact: true }).click()
    await page.getByRole('button', { name: 'Salgsarkiv og opptjening', exact: true }).click()
  } else throw new Error(`Unknown workspace: ${name}`)
}
