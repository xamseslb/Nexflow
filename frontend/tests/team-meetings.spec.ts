import { expect, test, type Page } from '@playwright/test'
import { addDays, osloDay } from '../src/components/activity/dates'

async function go(page: Page, label: string) {
  const menu = page.getByRole('button', { name: 'Åpne meny' })
  if (await menu.isVisible()) await menu.click()
  await page.getByRole('navigation').getByRole('button', { name: label, exact: true }).click()
}

test('internal meetings can be created, rescheduled and cancelled without customer booking', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Åpne demonstrasjon' }).click()
  await go(page, 'Teammøter')
  const section = page.getByRole('region', { name: 'Interne teammøter', exact: true })
  await section.getByRole('button', { name: 'Nytt teammøte' }).click()
  const form = page.getByRole('dialog', { name: 'Nytt teammøte', exact: true })
  const day = addDays(osloDay(), 2)
  await form.getByLabel('Tittel', { exact: true }).fill('Ukens prioriteringer')
  await form.getByLabel('Start (norsk tid)').fill(`${day}T09:00`)
  await form.getByLabel('Slutt (norsk tid)').fill(`${day}T10:00`)
  await form.getByLabel('Sted eller møtelenke').fill('Møterom Nord')
  await form.getByLabel('Agenda').fill('Fordeling av oppgaver internt')
  await form.getByRole('button', { name: 'Lagre teammøte' }).click()
  await expect(form).toHaveCount(0)
  await expect(section.getByRole('heading', { name: 'Ukens prioriteringer' })).toBeVisible()
  await expect(section).toContainText('09:00–10:00')
  await go(page, 'Kunder')
  await go(page, 'Teammøter')
  await expect(section.getByText('Møterom Nord', { exact: true })).toBeVisible()
  await section.getByRole('button', { name: 'Rediger teammøte' }).click()
  const edit = page.getByRole('dialog', { name: 'Rediger teammøte', exact: true })
  await edit.getByLabel('Start (norsk tid)').fill(`${day}T11:00`)
  await edit.getByLabel('Slutt (norsk tid)').fill(`${day}T12:00`)
  await edit.getByRole('button', { name: 'Lagre teammøte' }).click()
  await expect(edit).toHaveCount(0)
  await expect(section).toContainText('11:00–12:00')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await section.getByRole('button', { name: 'Rediger teammøte' }).click()
  await edit.getByRole('button', { name: 'Avlys teammøte', exact: true }).click()
  await edit.getByRole('button', { name: 'Bekreft avlysning' }).click()
  await expect(edit).toHaveCount(0)
  await expect(section).toContainText('Ingen teammøter i utvalget')
  await section.getByLabel('Vis tidligere og avlyste møter').check()
  await expect(section.getByRole('heading', { name: 'Ukens prioriteringer' })).toBeVisible()
  await expect(section.getByText('Avlyst', { exact: true })).toBeVisible()
  await expect(section.getByRole('button', { name: 'Rediger teammøte' })).toHaveCount(0)
})
