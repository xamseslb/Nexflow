import { expect, test, type Page } from '@playwright/test'

async function navigate(page: Page, name: string) {
  const menu = page.getByRole('button', { name: 'Åpne meny' })
  if (await menu.isVisible()) await menu.click()
  await page.getByRole('navigation').getByRole('button', { name, exact: true }).click()
}

test('website agreement works without active products and appears on the customer', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Åpne demonstrasjon' }).click()
  await page.getByRole('button', { name: 'Nytt lead', exact: true }).click()
  await page
    .getByLabel('Bedrift / navn')
    .fill(
      'Fiktiv testbedrift med et svært langt juridisk foretaksnavn for nettsider og digitale tjenester AS',
    )
  await page.getByLabel('Telefon', { exact: true }).fill('+4799999999')
  await page.getByRole('button', { name: 'Legg til lead' }).click()
  await navigate(page, 'Produkter')
  for (const product of ['Vekstpakke · Nettside', 'Synlighet · Oppstart']) {
    const row = page.locator('.commerce-product').filter({ hasText: product })
    await row.locator('summary').click()
    await row.getByRole('button', { name: 'Rediger produkt' }).click()
    const edit = page.getByRole('dialog', { name: 'Rediger produkt' })
    await edit.getByLabel('Tilgjengelig for nye ordre').uncheck()
    await edit.getByRole('button', { name: 'Lagre produkt' }).click()
    await expect(edit).not.toBeVisible()
  }
  await expect(page.locator('.commerce-product')).toHaveCount(0)
  await navigate(page, 'Avtaler')
  await page.getByRole('button', { name: 'Registrer avtale', exact: true }).click()
  const form = page.getByRole('dialog', { name: 'Registrer avtale' })
  expect(await form.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
  await form.getByLabel('Kunde', { exact: true }).selectOption('1')
  await form.getByLabel('Hva er avtalt?').fill('Nettside med fem sider og kontaktskjema')
  await form.getByLabel('Avtalt pris (kr)').fill('25000')
  await form.getByRole('button', { name: 'Registrer avtale', exact: true }).click()
  await expect(form).toBeVisible() // Missing customer confirmation must not create a deal.
  await form
    .getByLabel('Kundens bekreftelse', { exact: true })
    .fill('Kunden bekreftet per e-post, TEST-AVTALE')
  await form.locator('summary').click()
  await form.getByLabel('Månedlig drift (kr)', { exact: true }).fill('499')
  await form.getByRole('button', { name: 'Registrer avtale', exact: true }).click()
  const detail = page.getByRole('dialog', { name: 'Ordredetaljer' })
  await expect(detail.locator('.commerce-status')).toHaveText('Bekreftet av kunden')
  await expect(detail).toContainText('Nettside med fem sider og kontaktskjema')
  await expect(detail).toContainText('TEST-AVTALE')
  await expect(detail).toContainText('ekskl. mva.')
  await expect(detail.locator('.commerce-total')).toHaveCount(2)
  await expect(detail.getByRole('button', { name: 'Registrer tilbud', exact: true })).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await detail.getByRole('button', { name: 'Åpne kundekort' }).click()
  const customer = page.getByRole('region', { name: 'Kundens ordre' })
  await expect(customer).toContainText('Nettside med fem sider og kontaktskjema')
  await customer.getByRole('button', { name: 'Registrer avtale' }).click()
  await expect(form.getByLabel('Kunde', { exact: true })).toHaveValue('1')
})

test('catalog and order preserve separate recurring prices and require documented confirmation', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Åpne demonstrasjon' }).click()
  await navigate(page, 'Produkter')
  await page.getByRole('button', { name: 'Nytt produkt', exact: true }).click()
  const catalogForm = page.getByRole('dialog', { name: 'Nytt produkt' })
  await catalogForm.getByLabel('Produktnavn').fill('Driftsavtale – testprodukt')
  await catalogForm.getByLabel('Varenummer').fill('DEMO-DRIFT')
  await catalogForm.getByLabel('Kategori').fill('Drift')
  await catalogForm.getByLabel('Pris i kroner').fill('299.50')
  await catalogForm.getByLabel('Betalingsintervall').selectOption('monthly')
  await catalogForm.getByRole('button', { name: 'Lagre produkt' }).click()
  await expect(catalogForm).not.toBeVisible()
  await expect(page.getByRole('region', { name: 'Produktkatalog' })).toContainText(
    'Driftsavtale – testprodukt',
  )
  await navigate(page, 'Avtaler')
  await page.getByRole('button', { name: 'Tilbud fra katalog', exact: true }).click()
  const newOrder = page.getByRole('dialog', { name: 'Ny ordre' })
  await newOrder.getByLabel('Kunde', { exact: true }).selectOption('1')
  await newOrder.getByLabel('Produkt 1', { exact: true }).selectOption('growth')
  await newOrder.getByRole('button', { name: 'Legg til produkt' }).click()
  const monthly = newOrder.getByLabel('Produkt 2', { exact: true })
  await monthly.selectOption({
    label:
      (await monthly
        .locator('option')
        .filter({ hasText: 'Driftsavtale – testprodukt' })
        .textContent()) || '',
  })
  await newOrder.getByLabel('Antall 2', { exact: true }).fill('2')
  await expect(newOrder.locator('.commerce-total')).toHaveCount(2)
  await expect(newOrder.locator('.commerce-total').filter({ hasText: 'Per måned' })).toContainText(
    '599',
  )
  await newOrder.getByRole('button', { name: 'Opprett utkast' }).click()
  const detail = page.getByRole('dialog', { name: 'Ordredetaljer' })
  await expect(detail).toContainText('Driftsavtale – testprodukt')
  await expect(detail).toContainText('Utkast')
  await detail.getByRole('button', { name: 'Registrer tilbud', exact: true }).click()
  await detail
    .getByLabel('Dokumentasjon for statusendringen')
    .fill('Tilbud gjennomgått på telefon, referanse TEST-001.')
  await detail.getByRole('button', { name: 'Bekreft statusendring' }).click()
  await expect(detail.locator('.commerce-status')).toContainText('Venter på kundens svar')
  await detail.getByRole('button', { name: 'Registrer kundens bekreftelse' }).click()
  await detail
    .getByLabel('Dokumentasjon for statusendringen')
    .fill('Kundens bekreftelse mottatt per e-post, referanse TEST-002.')
  await detail.getByRole('button', { name: 'Bekreft statusendring' }).click()
  await expect(detail.locator('.commerce-status')).toContainText('Bekreftet av kunden')
  await detail.getByRole('button', { name: 'Lukk', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Ordrearbeidsflate' })).toContainText('4')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('inbox records manual customer response without silently confirming the order', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Åpne demonstrasjon' }).click()
  await navigate(page, 'Samtaler innboks')
  await page.getByRole('button', { name: /^Fjord & Form/ }).click()
  await page.getByLabel('Registrer i historikken').selectOption('inbound')
  await page
    .getByLabel('Meldingsinnhold', { exact: true })
    .fill('Kan dere forklare hva som er inkludert i prisen?')
  await page
    .getByLabel('Kilde og dokumentasjon')
    .fill('Telefon fra kunden, samtalereferanse TEST-004')
  await page.getByRole('button', { name: 'Lagre i historikken' }).click()
  await page.getByRole('button', { name: /^Har kundesvar/ }).click()
  await page.getByRole('button', { name: /^Fjord & Form/ }).click()
  await expect(page.getByLabel('Meldingshistorikk')).toContainText(
    'Kan dere forklare hva som er inkludert i prisen?',
  )
  await page.getByRole('button', { name: 'Åpne ordre', exact: true }).click()
  const detail = page.getByRole('dialog', { name: 'Ordredetaljer' })
  await expect(detail.locator('.commerce-status')).toContainText('Venter på kundens svar')
  await expect(detail).toContainText('Statusendringer sender ingen meldinger')
})

test('order column preferences and selected export operate on visible rows', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Åpne demonstrasjon' }).click()
  await navigate(page, 'Avtaler')
  await page.getByLabel('Ordrestatus', { exact: true }).selectOption('offered')
  await expect(page.locator('.commerce-table tbody tr')).toHaveCount(1)
  await page.getByText('Kolonner 8/8', { exact: true }).click()
  await page.getByLabel('Telefon', { exact: true }).uncheck()
  await expect(page.getByRole('columnheader', { name: 'Telefon', exact: true })).toHaveCount(0)
  await page.getByText('Kolonner 7/8', { exact: true }).click()
  await page.getByLabel('Velg alle ordre på denne siden').check()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Eksporter 1 valgte' }).click()
  expect((await download).suggestedFilename()).toBe('nexflow-ordre.csv')
  await page.getByLabel('Ordrestatus', { exact: true }).selectOption('customer_confirmed')
  await expect(page.getByRole('button', { name: 'Eksporter 1 valgte' })).toHaveCount(0)
})

test('an API order with locked prices still allows documented customer confirmation', async ({
  page,
}) => {
  const id = '00000000-0000-4000-8000-000000000001'
  const user = {
    id,
    email: 'commerce@example.invalid',
    aud: 'authenticated',
    role: 'authenticated',
    app_metadata: {},
    user_metadata: { nexflow_tour_seen: true },
    identities: [],
    created_at: new Date().toISOString(),
  }
  const exp = Math.floor(Date.now() / 1000) + 3600
  const token = [
    '{"alg":"HS256"}',
    JSON.stringify({ sub: id, exp, aud: 'authenticated', role: 'authenticated' }),
    'test-signature',
  ]
    .map((value) => Buffer.from(value).toString('base64url'))
    .join('.')
  await page.route('https://nexflow-e2e.invalid/**', (route) =>
    route.fulfill({
      json: new URL(route.request().url()).pathname.includes('/token')
        ? {
            user,
            access_token: token,
            refresh_token: 'test-refresh',
            expires_in: 3600,
            expires_at: exp,
            token_type: 'bearer',
          }
        : user,
    }),
  )
  let transitioned = false
  const order = {
    id: 'order-one',
    number: 'N-ABCDEF01',
    lead_id: 'lead-one',
    seller_id: id,
    customer: { company: 'Testkunde AS', contact: 'Testkontakt', phone: '', city: 'Oslo' },
    status: 'offered',
    items: [
      {
        product_id: 'product-one',
        name: 'Testprodukt',
        sku: 'TEST',
        quantity: 1,
        unit_price_ore: 100000,
        line_total_ore: 100000,
        billing_interval: 'one_time',
        price_includes_vat: true,
      },
    ],
    total_ore: 100000,
    totals: { one_time: 100000, monthly: 0, yearly: 0 },
    note: '',
    due_at: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    offered_at: new Date().toISOString(),
    confirmed_at: null as string | null,
    completed_at: null,
    version: 2,
    can_edit: false,
    can_manage: true,
    messages: [],
  }
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname.replace('/api/v1', '')
    if (path === '/projects')
      return route.fulfill({
        json: [
          {
            id: 'one',
            name: 'Testprosjekt',
            role: 'seller',
            active: true,
            kind: 'b2b',
            partner_id: 'partner',
            description: '',
          },
        ],
      })
    if (path.endsWith('/leads'))
      return route.fulfill({
        json: [
          {
            id: 'lead-one',
            project_id: 'one',
            company: 'Testkunde AS',
            contact: 'Testkontakt',
            phone: '',
            kind: 'b2b',
            status: 'new',
            priority: 0,
            industry: '',
            city: 'Oslo',
            summary: '',
            blocked: false,
            enrichment: {},
          },
        ],
      })
    if (['/sales', '/products', '/meetings', '/calls/open'].some((suffix) => path.endsWith(suffix)))
      return route.fulfill({ json: [] })
    if (path.endsWith('/orders/order-one/transition')) {
      expect(req.method()).toBe('POST')
      expect(req.postDataJSON()).toEqual({
        version: 2,
        status: 'customer_confirmed',
        evidence: 'E-post fra kunden, referanse TEST-CONFIRM.',
      })
      transitioned = true
      order.status = 'customer_confirmed'
      order.confirmed_at = new Date().toISOString()
      order.version = 3
      return route.fulfill({ json: order })
    }
    if (path.endsWith('/orders/order-one')) return route.fulfill({ json: order })
    if (path.endsWith('/orders'))
      return route.fulfill({
        json: {
          items: [order],
          total: 1,
          limit: 50,
          offset: 0,
          summary: {
            draft: 0,
            offered: transitioned ? 0 : 1,
            customer_confirmed: transitioned ? 1 : 0,
            completed: 0,
            cancelled: 0,
            overdue: 0,
            replied: 0,
          },
        },
      })
    return route.fulfill({ status: 404, json: { detail: 'Ikke del av denne isolerte testen' } })
  })
  await page.goto('/')
  await page.getByLabel('E-postadresse', { exact: true }).fill('commerce@example.invalid')
  await page.getByLabel('Passord', { exact: true }).fill('test-only-password')
  await page.getByRole('button', { name: 'Logg inn', exact: true }).click()
  await expect(page.getByLabel('Aktivt prosjekt')).toContainText('Testprosjekt')
  await navigate(page, 'Avtaler')
  await page.getByRole('button', { name: '#N-ABCDEF01', exact: true }).click()
  const detail = page.getByRole('dialog', { name: 'Ordredetaljer' })
  await expect(detail.getByRole('button', { name: 'Endre utkast' })).toHaveCount(0)
  await expect(detail.getByRole('button', { name: 'Endre oppfølging' })).toBeVisible()
  await detail.getByRole('button', { name: 'Registrer kundens bekreftelse' }).click()
  await detail
    .getByLabel('Dokumentasjon for statusendringen')
    .fill('E-post fra kunden, referanse TEST-CONFIRM.')
  await detail.getByRole('button', { name: 'Bekreft statusendring' }).click()
  await expect(detail.locator('.commerce-status')).toHaveText('Bekreftet av kunden')
  expect(transitioned).toBe(true)
})

test('customer profile shows only that customer’s orders and opens the selected order', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Åpne demonstrasjon' }).click()
  await navigate(page, 'Kunder')
  await page
    .locator('.customer-index')
    .getByRole('button', { name: /Fjord & Form/ })
    .click()
  const orders = page.getByRole('region', { name: 'Kundens ordre' })
  await expect(orders).toContainText('#00001')
  await expect(orders).not.toContainText('#00002')
  await orders.getByRole('button', { name: /#00001/ }).click()
  const detail = page.getByRole('dialog', { name: 'Ordredetaljer' })
  await expect(detail).toContainText('Fjord & Form')
  await expect(detail).toContainText('#00001')
  await detail.getByRole('button', { name: 'Lukk', exact: true }).click()
  await navigate(page, 'Kunder')
  const customerIndex = page.locator('.customer-index')
  if (!(await customerIndex.isVisible())) {
    await page
      .getByRole('region', { name: 'Kundeprofil', exact: true })
      .getByRole('button', { name: 'Kunderegister', exact: true })
      .click()
  }
  await page
    .locator('.customer-index')
    .getByRole('button', { name: /Nordlys Elektro/ })
    .click()
  await expect(orders).toContainText('#00002')
  await expect(orders).not.toContainText('#00001')
})
