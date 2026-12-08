import { expect, test, type Page } from '@playwright/test'

async function navigate(page: Page, name: string) {
  const menu = page.getByRole('button', { name: 'Åpne meny' })
  if (await menu.isVisible()) await menu.click()
  await page.getByRole('navigation').getByRole('button', { name, exact: true }).click()
}

test('dark default, saved light choice and every new workspace fits the viewport', async ({
  page,
}, testInfo) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Åpne demonstrasjon' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  for (const [index, name] of [
    'Oversikt',
    'Min statistikk',
    'Avtaler',
    'Oppfølging',
    'Kart',
    'Innstillinger',
  ].entries()) {
    await navigate(page, name)
    await expect(page.getByRole('heading', { name, exact: true }).first()).toBeVisible()
    await expect(page.getByText('Åpner arbeidsområdet…')).toHaveCount(0)
    await page.screenshot({
      path: testInfo.outputPath(`dark-${index}.png`),
      fullPage: true,
      scale: 'css',
    })
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      name,
    ).toBeLessThanOrEqual(page.viewportSize()!.width)
  }
  await page.getByRole('button', { name: 'Lyst', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.reload()
  await page.getByRole('button', { name: 'Åpne demonstrasjon' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.screenshot({
    path: testInfo.outputPath('light-overview.png'),
    fullPage: true,
    scale: 'css',
  })
  await navigate(page, 'Avtaler')
  await expect(page.getByText('Åpner arbeidsområdet…')).toHaveCount(0)
  await page.screenshot({
    path: testInfo.outputPath('light-orders.png'),
    fullPage: true,
    scale: 'css',
  })
})

test('collapsed sidebar retains accessible navigation', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Desktop sidebar only')
  await page.goto('/')
  await page.getByRole('button', { name: 'Åpne demonstrasjon' }).click()
  await expect(page.getByRole('button', { name: 'Vis informasjon' })).toBeInViewport()
  await page.getByRole('button', { name: 'Minimer sidemenyen' }).click()
  await page.getByRole('navigation').getByRole('button', { name: 'Avtaler', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Avtaler', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Utvid sidemenyen' }).click()
  await expect(page.locator('.app-shell')).not.toHaveClass(/nav-collapsed/)
})

const appearanceUserId = '00000000-0000-4000-8000-000000000001'

/** Keep account metadata on the mocked server, independently of each browser's storage. */
async function appearanceAccount(
  page: Page,
  metadata: Record<string, unknown>,
  options: { loginTheme?: 'dark' | 'light'; beforeSave?: () => Promise<boolean> } = {},
) {
  const exp = Math.floor(Date.now() / 1000) + 3600
  const token = [
    '{"alg":"HS256","typ":"JWT"}',
    JSON.stringify({ sub: appearanceUserId, aud: 'authenticated', role: 'authenticated', exp }),
    'signature',
  ]
    .map((part) => Buffer.from(part).toString('base64url'))
    .join('.')
  const user = {
    id: appearanceUserId,
    email: 'appearance@example.invalid',
    aud: 'authenticated',
    role: 'authenticated',
    app_metadata: {},
    user_metadata: metadata,
    identities: [],
    created_at: new Date().toISOString(),
  }
  const writes: string[] = []
  let reads = 0
  const unhandled: string[] = []
  await page.route('https://nexflow-e2e.invalid/**', async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    if (path === '/auth/v1/token')
      return route.fulfill({
        json: {
          user: {
            ...user,
            // A stale login response must not replace the latest account preference.
            user_metadata: {
              ...metadata,
              ...(options.loginTheme ? { nexflow_theme: options.loginTheme } : {}),
            },
          },
          access_token: token,
          refresh_token: 'test-appearance-refresh',
          token_type: 'bearer',
          expires_in: 3600,
          expires_at: exp,
        },
      })
    if (path === '/auth/v1/user') {
      if (request.method() === 'PUT') {
        const data = request.postDataJSON().data
        if (data.nexflow_theme) {
          writes.push(data.nexflow_theme)
          if (options.beforeSave && !(await options.beforeSave()))
            return route.fulfill({
              status: 422,
              json: { msg: 'Unable to save account preference', error_code: 'validation_failed' },
            })
        }
        Object.assign(metadata, data)
      } else reads++
      return route.fulfill({ json: user })
    }
    unhandled.push(path)
    return route.fulfill({ status: 404 })
  })
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname.replace('/api/v1', '')
    if (request.headers().authorization !== 'Bearer ' + token) return route.fulfill({ status: 401 })
    if (path === '/projects')
      return route.fulfill({
        json: [
          { id: 'appearance', name: 'Utseendetest', role: 'seller', active: true, kind: 'b2b' },
        ],
      })
    if (['/leads', '/products', '/meetings', '/sales'].some((suffix) => path.endsWith(suffix)))
      return route.fulfill({ json: [] })
    if (path.endsWith('/team-meetings'))
      return route.fulfill({ json: { items: [], has_more: false } })
    if (path.endsWith('/calendar')) return route.fulfill({ json: { items: [], truncated: false } })
    if (path.endsWith('/orders'))
      return route.fulfill({
        json: {
          items: [],
          total: 0,
          limit: 2,
          offset: 0,
          summary: { total: 0, confirmed: 0, awaiting: 0, overdue: 0 },
        },
      })
    if (path.endsWith('/activity-statistics'))
      return route.fulfill({
        json: {
          totals: {
            user_id: appearanceUserId,
            name: 'Tematester',
            calls: 0,
            answered: 0,
            sales: 0,
            revenue_ore: 0,
            orders: 0,
            confirmed_orders: 0,
            answer_rate: null,
            sales_per_answer: null,
            talk_seconds: null,
            work_seconds: null,
          },
          leaderboard: [],
          active_days: 0,
          generated_at: new Date().toISOString(),
          days: [],
          hours: Array.from({ length: 24 }, (_, hour) => ({ hour, calls: 0 })),
          definitions: {},
          telephony_connected: false,
        },
      })
    unhandled.push(path)
    return route.fulfill({ status: 404 })
  })
  return { writes, reads: () => reads, unhandled }
}

async function loginAppearance(page: Page) {
  await page.goto('/')
  await page.getByLabel('E-postadresse').fill('appearance@example.invalid')
  await page.getByLabel('Passord', { exact: true }).fill('test-only-password')
  await page.getByRole('button', { name: 'Logg inn', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Oversikt', exact: true })).toBeVisible()
  await navigate(page, 'Innstillinger')
  await expect(page.getByRole('button', { name: 'Lyst', exact: true })).toBeVisible()
}

test('authenticated theme is saved to the account and restored on a fresh device', async ({
  page,
  browser,
  baseURL,
}) => {
  const metadata: Record<string, unknown> = { nexflow_tour_seen: true, nexflow_theme: 'dark' }
  const account = await appearanceAccount(page, metadata)
  await loginAppearance(page)
  await page.getByRole('button', { name: 'Lyst', exact: true }).click()
  await expect.poll(() => metadata.nexflow_theme).toBe('light')
  await expect(page.getByRole('button', { name: 'Lyst', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  expect(account.writes).toEqual(['light'])

  const otherDevice = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    storageState: { cookies: [], origins: [] },
  })
  try {
    const otherPage = await otherDevice.newPage()
    const otherAccount = await appearanceAccount(otherPage, metadata, { loginTheme: 'dark' })
    await otherPage.goto('/')
    expect(
      await otherPage.evaluate(
        (id) => localStorage.getItem('nexflow:theme:' + id),
        appearanceUserId,
      ),
    ).toBeNull()
    await loginAppearance(otherPage)
    await expect(otherPage.locator('html')).toHaveAttribute('data-theme', 'light')
    await expect(otherPage.getByRole('button', { name: 'Lyst', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect.poll(otherAccount.reads).toBeGreaterThan(0)
    expect(otherAccount.writes).toEqual([])
    expect(otherAccount.unhandled).toEqual([])
    expect(
      await otherPage.evaluate(
        (id) => localStorage.getItem('nexflow:theme:' + id),
        appearanceUserId,
      ),
    ).toBe('light')
  } finally {
    await otherDevice.close()
  }
  expect(account.unhandled).toEqual([])
})

test('failed account save stays local, explains the failure and can be retried', async ({
  page,
}) => {
  const metadata: Record<string, unknown> = { nexflow_tour_seen: true, nexflow_theme: 'dark' }
  let allowSave = false
  const account = await appearanceAccount(page, metadata, { beforeSave: async () => allowSave })
  await loginAppearance(page)
  const light = page.getByRole('button', { name: 'Lyst', exact: true })
  await light.click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await expect(page.getByRole('alert')).toContainText('Kunne ikke lagre det på kontoen')
  expect(metadata.nexflow_theme).toBe('dark')
  expect(
    await page.evaluate((id) => localStorage.getItem('nexflow:theme:' + id), appearanceUserId),
  ).toBe('light')
  allowSave = true
  await light.click()
  await expect.poll(() => metadata.nexflow_theme).toBe('light')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(light).toBeEnabled()
  expect(account.writes).toEqual(['light', 'light'])
  expect(account.unhandled).toEqual([])
})

test('pending theme saves disable both controls and subsequent choices persist in order', async ({
  page,
}) => {
  const metadata: Record<string, unknown> = { nexflow_tour_seen: true, nexflow_theme: 'dark' }
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  const account = await appearanceAccount(page, metadata, {
    beforeSave: async () => {
      await pending
      return true
    },
  })
  await loginAppearance(page)
  const light = page.getByRole('button', { name: 'Lyst', exact: true })
  const dark = page.getByRole('button', { name: 'Mørkt', exact: true })
  try {
    await light.click()
    await expect.poll(() => account.writes.length).toBe(1)
    await expect(light).toBeDisabled()
    await expect(dark).toBeDisabled()
    await expect(
      page.getByRole('button', { name: 'Bytt til mørkt tema', exact: true }),
    ).toBeDisabled()
    expect(metadata.nexflow_theme).toBe('dark')
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  } finally {
    release()
  }
  await expect(dark).toBeEnabled()
  await dark.click()
  await expect.poll(() => account.writes).toEqual(['light', 'dark'])
  await expect.poll(() => metadata.nexflow_theme).toBe('dark')
  await expect(dark).toBeEnabled()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  expect(account.unhandled).toEqual([])
})
