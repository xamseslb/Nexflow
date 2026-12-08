import { expect, test, type Page } from '@playwright/test'

async function navigate(page: Page, name: string) {
  const menu = page.getByRole('button', { name: 'Åpne meny' })
  if (await menu.isVisible()) await menu.click()
  await page.getByRole('navigation').getByRole('button', { name, exact: true }).click()
}
test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Åpne demonstrasjon' }).click()
  await navigate(page, 'Ringekøer')
})

test('list membership filters move contacts in and out without changing their status', async ({
  page,
}, testInfo) => {
  const dialog = page.locator('[role=dialog]:visible, .customer-next-card:visible').last()
  await page.getByRole('button', { name: 'Administrer Interesserte bedrifter' }).click()
  await dialog.getByRole('button', { name: 'I denne listen', exact: true }).click()
  await expect(dialog.getByRole('checkbox')).toHaveCount(2)
  await expect(dialog.getByRole('checkbox', { name: /Fjord & Form/ })).toBeEnabled()
  await dialog.getByRole('checkbox', { name: /Fjord & Form/ }).check()
  await dialog.getByRole('button', { name: 'Ta ut av listen (1)' }).click()
  await page.getByRole('button', { name: 'Administrer Interesserte bedrifter' }).click()
  await dialog.getByRole('button', { name: 'I denne listen', exact: true }).click()
  await expect(dialog.getByRole('checkbox')).toHaveCount(1)
  await dialog.getByRole('button', { name: 'Utenfor listen', exact: true }).click()
  await expect(dialog.getByRole('checkbox', { name: /Nordlys Elektro/ })).toHaveCount(0)
  await dialog.getByLabel('Søk i prosjektkontakter').fill('Fjord')
  await expect(dialog.getByRole('checkbox')).toHaveCount(1)
  await expect(dialog.getByRole('checkbox')).toHaveAccessibleName(/Uten ringeliste/)
  await dialog.getByRole('checkbox').check()
  await page.screenshot({ path: testInfo.outputPath('queue-membership.png'), fullPage: true })
  await dialog.getByRole('button', { name: 'Flytt til listen (1)' }).click()
  await page.getByRole('button', { name: 'Åpne Interesserte bedrifter' }).click()
  await expect(dialog.getByRole('heading', { name: 'Fjord & Form' })).toBeVisible()
  await expect(dialog).toContainText('0 fullførte samtaler')
})

test('previous and next browse contacts without logging calls and protect an active call', async ({
  page,
}, testInfo) => {
  await page.getByRole('button', { name: 'Åpne Interesserte bedrifter' }).click()
  const dialog = page.locator('[role=dialog]:visible, .customer-next-card:visible').last()
  await expect(dialog).toContainText('1 av 2')
  await expect(dialog.getByRole('button', { name: 'Forrige', exact: true })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Neste', exact: true }).click()
  await expect(dialog.getByRole('heading', { name: 'Nordlys Elektro' })).toBeVisible()
  await expect(dialog).toContainText('2 av 2')
  await expect(dialog.getByRole('button', { name: 'Neste', exact: true })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Forrige', exact: true }).click()
  await expect(dialog.getByRole('heading', { name: 'Fjord & Form' })).toBeVisible()
  await expect(dialog).toContainText('0 fullførte samtaler')
  await page.screenshot({ path: testInfo.outputPath('queue-navigation.png'), fullPage: true })
  await dialog.getByRole('button', { name: 'Simuler oppringing' }).click()
  await expect(dialog.getByRole('button', { name: 'Neste', exact: true })).toBeDisabled()
  await dialog.getByRole('button', { name: 'Svar', exact: true }).click()
  await dialog.getByRole('button', { name: 'Lagre og vis neste kontakt' }).click()
  await expect(dialog.getByRole('heading', { name: 'Nordlys Elektro' })).toBeVisible()
  await expect(dialog).toContainText('1 fullført samtale')
})

test('manager creates and assigns list, moves contacts and progresses after saved outcome', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Ny ringeliste' }).click()
  const dialog = page.locator('[role=dialog]:visible, .customer-next-card:visible').last()
  await dialog.getByLabel('Listenavn').fill('Oppfølging november')
  await dialog.getByRole('radio', { name: /Hot/ }).check()
  await dialog.getByLabel('Ansvarlig selger').selectOption('demo-me')
  await dialog.getByRole('button', { name: 'Opprett liste' }).click()
  await page.getByRole('button', { name: 'Administrer Oppfølging november' }).click()
  await dialog.getByRole('checkbox', { name: /Fjord & Form/ }).check()
  await dialog.getByRole('checkbox', { name: /Løkka Kaffebrenneri/ }).check()
  await dialog.getByRole('button', { name: 'Flytt til listen (2)' }).click()
  await page.getByRole('button', { name: 'Åpne Oppfølging november' }).click()
  await expect(dialog.getByRole('heading', { name: 'Fjord & Form' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Simuler oppringing' }).click()
  await dialog.getByRole('button', { name: 'Svar', exact: true }).click()
  await dialog.getByLabel('Samtalenotat').fill('Send informasjon før møtet.')
  await page.getByRole('button', { name: 'Tilbake til listene', exact: true }).first().click()
  await dialog.getByRole('button', { name: 'Fortsett samtalen' }).click()
  await expect(dialog.getByLabel('Samtalenotat')).toHaveValue('Send informasjon før møtet.')
  await dialog.getByRole('button', { name: 'Lagre og vis neste kontakt' }).click()
  await expect(dialog.getByRole('heading', { name: 'Løkka Kaffebrenneri' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Tilbake til listene' }).first().click()
  await navigate(page, 'Oversikt')
  await navigate(page, 'Ringekøer')
  await page.getByRole('button', { name: 'Åpne Oppfølging november' }).click()
  await expect(dialog.getByRole('heading', { name: 'Løkka Kaffebrenneri' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Tilbake til listene' }).first().click()
  await page.getByRole('button', { name: 'Administrer Oppfølging november' }).click()
  await dialog.getByLabel('Ansvarlig selger').selectOption('demo-seller')
  await dialog.getByRole('button', { name: 'Lagre tildeling' }).click()
  await expect(page.getByRole('article').filter({ hasText: 'Oppfølging november' })).toContainText(
    'Alex',
  )
})

test('future callbacks and blocked contacts stay out of queue, project switch resets demo', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Cold', exact: true }).click()
  const dialog = page.locator('[role=dialog]:visible, .customer-next-card:visible').last()
  await page.getByRole('button', { name: 'Åpne Nye bedriftskontakter' }).click()
  await dialog.getByRole('button', { name: 'Simuler oppringing' }).click()
  await dialog.getByRole('button', { name: 'Ring tilbake', exact: true }).click()
  await dialog.getByLabel('Tidspunkt for tilbakekalling').fill('2099-11-23T11:00')
  await dialog.getByRole('button', { name: 'Lagre og vis neste kontakt' }).click()
  await expect(dialog.getByText('Ingen kontakter klare til å ringes')).toBeVisible()
  await dialog.getByRole('button', { name: 'Tilbake til listene' }).first().click()
  await page.getByRole('button', { name: 'Winback', exact: true }).click()
  await page.getByRole('button', { name: 'Åpne Tidligere kunder' }).click()
  await expect(dialog.getByRole('heading', { name: 'Grønn Hverdag' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Simuler oppringing' }).click()
  await dialog.getByRole('button', { name: 'Ikke svar' }).click()
  await dialog.getByRole('button', { name: 'Lagre og vis neste kontakt' }).click()
  await expect(dialog.getByText('Ingen kontakter klare til å ringes')).toBeVisible()
  await dialog.getByRole('button', { name: 'Tilbake til listene' }).first().click()
  await page.getByLabel('Aktivt prosjekt').selectOption('demo-2')
  await expect(page.getByRole('heading', { name: 'Ingen ringelister å vise' })).toBeVisible()
})

for (const kind of ['Salg', 'Møte'] as const) {
  test(`saved ${kind} outcome opens the form for the previous contact and resumes queue`, async ({
    page,
  }) => {
    await page.getByRole('button', { name: 'Åpne Interesserte bedrifter' }).click()
    const dialog = page.locator('[role=dialog]:visible, .customer-next-card:visible').last()
    await dialog.getByRole('button', { name: 'Simuler oppringing' }).click()
    await dialog.getByRole('button', { name: kind, exact: true }).click()
    await dialog.getByRole('button', { name: 'Lagre og vis neste kontakt' }).click()
    await expect(dialog.getByRole('heading', { name: 'Nordlys Elektro' })).toBeVisible()
    await dialog
      .getByRole('button', {
        name: kind === 'Salg' ? 'Registrer avtale' : 'Book møte',
        exact: true,
      })
      .click()
    await expect(dialog).toContainText('Fjord & Form')
    if (kind === 'Salg') {
      await dialog.getByLabel('Avtalt pris (kr)').fill('19000')
      await dialog
        .getByLabel('Kundens bekreftelse', { exact: true })
        .fill('Kunden bekreftet på e-post')
      await dialog.getByRole('button', { name: 'Send til lederkontroll', exact: true }).click()
    } else {
      await dialog.getByLabel('Tidspunkt').fill('2099-11-23T11:00')
      await dialog.getByLabel('Closer').selectOption({ index: 1 })
      for (const label of ['Behov', 'Budsjett', 'Beslutningstaker', 'Tidslinje'])
        await dialog.getByLabel(label).fill('Avklart')
      await dialog.getByRole('button', { name: 'Registrer møte' }).click()
    }
    await expect(dialog.getByRole('heading', { name: 'Nordlys Elektro' })).toBeVisible()
    await expect(dialog).toContainText('1 fullført samtale')
  })
}
