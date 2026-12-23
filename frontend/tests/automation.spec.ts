import { test, expect } from '@playwright/test'
import { goToWorkspace } from './workspace-navigation'
import { automationGuide } from '../src/lib/automationGuide'
import { adviceInput, diagnostic, isAdvice } from '../src/lib/automationAdvice'
import { prepare } from '../src/lib/salesBrief'
import type { Lead } from '../src/lib/crmTypes'

test('automation advice uses categorical inputs and rejects invented or conflicting advice', () => {
  const { signals } = prepare(
    { industry: 'Bilverksted', company: 'Unsent AS', phone: '12345678', enrichment: {} } as Lead,
    [],
    false,
  )
  const input = adviceInput(
    { ...signals, booking: true, form: true },
    'none',
    false,
    ['Flere bookinger'],
    'phone',
    'daily',
  )
  expect(input).toEqual({
    sector: 'workshop',
    website: 'missing',
    booking: null,
    form: null,
    channel: 'none',
    stage: 'after',
    priority: 'schedule',
    answer: 'phone',
    frequency: 'daily',
  })
  const choice = { provider: 'claude', opportunity: 'phone', focus: 'impact' }
  expect(isAdvice(choice, ['phone'], 'phone')).toBe(true)
  expect(isAdvice(choice, ['phone', 'mail'], 'mail')).toBe(false)
  expect(isAdvice({ ...choice, focus: 'Made up content' }, ['phone'])).toBe(false)
  expect(isAdvice({ ...choice, focus: 'constructor' }, ['phone'])).toBe(false)
  expect(isAdvice({ ...choice, provider: 'unknown' }, ['phone'])).toBe(false)
  const option = automationGuide(signals).options[0]
  expect(diagnostic(option, 'daily', 'impact').question).toContain('ringe tilbake')
  expect(diagnostic(option).question).toBe(option.question)
})

test('sector, measured features and explicit needs guide the conversation', () => {
  const cases = [
    ['Bilverksted', 'verkstedtime', 'phone'],
    ['Frisør', 'flytte en time', 'schedule'],
    ['Restaurant', 'bestille bord', 'schedule'],
    ['Arkitekt', 'oppdrag', 'mail'],
    ['Butikk', 'vare', 'service'],
    ['', 'åpningstiden', 'phone'],
  ]
  for (const [industry, text, id] of cases) {
    const { signals } = prepare({ industry, enrichment: {} } as Lead, [], false)
    const guide = automationGuide(signals)
    expect(guide.topic).toContain(text)
    expect(guide.options[0].id).toBe(id)
    expect(new Set(guide.options.map((o) => o.id)).size).toBe(5)
    expect(automationGuide(signals, ['Automatisere kundeservice']).options[0].id).toBe('service')
    expect(automationGuide(signals, [], 'phone').options[0].id).toBe('phone')
  }
  const measured = { sector: 'workshop', booking: true, form: true } as const
  expect(automationGuide(measured).options[0].question).toContain('manuelt')
  expect(automationGuide(measured, [], 'none').options[0].id).toBe('phone')
  expect(automationGuide(measured, [], 'none').options[1].question).not.toContain(
    'bestiller på nett',
  )
})

test('local automation guidance follows the conversation without changing the quote or leaking across leads', async ({
  page,
}, info) => {
  const calls: string[] = []
  page.on('request', (r) => {
    if (
      /openai\.com|anthropic\.com|brief-angle|automation-advice|specialist/.test(r.url()) &&
      r.method() === 'POST'
    )
      calls.push(r.url())
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Åpne demonstrasjon' }).click()
  await goToWorkspace(page, 'Tjenester og priser')
  await page.getByRole('button', { name: 'Ny tjeneste', exact: true }).click()
  const form = page.getByRole('dialog', { name: 'Ny tjeneste' })
  await form.getByLabel('Tjenestenavn').fill('Demopakke for nett')
  await form.getByLabel('Nettsidens totalpris i kroner').fill('30000')
  await form.getByLabel('Fast vedlikehold per måned i kroner').fill('499')
  await form.getByRole('button', { name: 'Lagre tjeneste' }).click()
  await expect(form).not.toBeVisible()
  await goToWorkspace(page, 'Kunder')
  const quote = page.getByRole('region', { name: 'Hurtigpris' })
  const pack = quote.getByLabel('Nettsidepakke')
  await pack.selectOption({ index: 1 })
  const productId = await pack.inputValue()
  await quote.getByLabel('Rabatt (%)').fill('10')
  const panel = page.getByRole('region', { name: 'AI og automatisering' })
  await page.getByRole('button', { name: 'Utforsk automatisering' }).click()
  await panel.getByRole('button', { name: 'Første kontakt' }).click()
  await expect(panel).toContainText('Hei Emma')
  await panel.getByRole('button', { name: 'Etter nettsiden' }).click()
  await expect(panel).toContainText('Vi har snakket om nettsiden')
  await panel.getByRole('button', { name: /E-post blir liggende/ }).click()
  await expect(panel).toContainText('Gmail')
  await expect(panel.getByRole('button', { name: 'Be AI om råd' })).toHaveCount(0)
  await panel.getByRole('button', { name: 'Sjeldnere' }).click()
  await expect(panel).toContainText('skal vi la det ligge')
  await panel.getByRole('button', { name: 'Daglig' }).click()
  await expect(panel).toContainText('felles innboks')
  await expect
    .poll(() => panel.evaluate((el) => el.scrollWidth - el.clientWidth))
    .toBeLessThanOrEqual(1)
  await panel.screenshot({ path: info.outputPath('automation.png'), scale: 'css' })
  await panel.getByRole('button', { name: 'Ingen behov nå' }).click()
  await expect(panel).toContainText('Avslutt temaet')
  await expect(panel.getByRole('button', { name: 'Lag utkast til spesialist' })).toHaveCount(0)
  await panel.getByRole('button', { name: 'Tilbake til samtalen' }).click()
  await expect(page.getByRole('region', { name: 'Telefonsamtale' })).toBeFocused()
  await page.getByRole('button', { name: 'Utforsk automatisering' }).click()
  await panel.getByRole('button', { name: /Vi rekker ikke telefonen/ }).click()
  await panel.getByRole('button', { name: 'Lag utkast til spesialist' }).click()
  const work = page.locator('.rd-dialogue').getByRole('region', { name: 'Spesialistoppfølging' })
  const need = work.locator('[name=need]')
  await expect(need).toHaveValue(/AI-resepsjonist/)
  await expect(need).not.toHaveValue(/daglig/)
  await expect(work.locator('[name=question]')).toHaveValue(/tilbakeringing/)
  await expect(work.locator('[name=service]')).toHaveValue('')
  await need.fill('Eget utkast')
  await panel.getByRole('button', { name: /E-post blir liggende/ }).click()
  await panel.getByRole('button', { name: 'Lag utkast til spesialist' }).click()
  await expect(need).toHaveValue('Eget utkast')
  await work.getByRole('button', { name: 'Erstatt tekst' }).click()
  await expect(need).toHaveValue(/E-postagent/)
  await expect(pack).toHaveValue(productId)
  await expect(quote.getByLabel('Rabatt (%)')).toHaveValue('10')
  await page.locator('.cq-browse').getByRole('button', { name: /Neste/ }).click()
  await panel.getByRole('button', { name: /AI og automatisering/ }).click()
  await expect(panel).not.toContainText('Gmail')
  await expect(panel).not.toContainText('Emma')
  await expect(page.locator('.rd-dialogue')).not.toHaveAttribute('open', '')
  expect(calls).toEqual([])
})

test('during a demo call the agent can refer a confirmed need without losing notes or the website conversation', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Åpne demonstrasjon' }).click()
  await goToWorkspace(page, 'Tjenester og priser')
  await page.getByRole('button', { name: 'Ny tjeneste', exact: true }).click()
  const form = page.getByRole('dialog', { name: 'Ny tjeneste' })
  await form.getByLabel('Type', { exact: true }).selectOption('service')
  await form.getByLabel('Tjenestenavn').fill('Digital kundeservice')
  await form.getByLabel('Pris i kroner').fill('1500')
  await form.getByRole('button', { name: 'Lagre tjeneste' }).click()
  await expect(form).not.toBeVisible()
  await goToWorkspace(page, 'Kunder')
  const call = page.getByRole('region', { name: 'Telefonsamtale' })
  await call.getByRole('button', { name: 'Simuler oppringing' }).click()
  const note = call.getByRole('textbox', { name: 'Samtalenotat' })
  await note.fill('Vi snakker om support')
  await call.getByRole('button', { name: 'På telefon', exact: true }).click()
  await call.getByRole('button', { name: 'Automatisere kundeservice' }).click()
  await call.getByRole('button', { name: 'Utforsk automatisering' }).click()
  const panel = page.getByRole('region', { name: 'AI og automatisering' })
  const first = panel
    .getByRole('group', { name: 'Kundens svar om automatisering' })
    .getByRole('button')
    .first()
  await expect(first).toContainText('Kundeservice med AI')
  await first.click()
  await panel.getByRole('button', { name: 'Daglig' }).click()
  await expect(panel).toContainText('Når ansatte må overta')
  await expect(panel).toContainText('en ansatt over')
  await panel.getByRole('button', { name: 'Lag utkast til spesialist' }).click()
  const work = page.locator('.rd-dialogue').getByRole('region', { name: 'Spesialistoppfølging' })
  await expect(work.locator('article')).toHaveCount(0)
  await expect(work.locator('[name=need]')).toHaveValue(/daglig/)
  await work.getByLabel('Tjeneste', { exact: true }).selectOption({ label: 'Digital kundeservice' })
  await work.getByRole('button', { name: 'Send til spesialistfordeling' }).click()
  await expect(work.getByRole('status')).toContainText('Sendt til lederens fordeling')
  await expect(work.locator('article')).toHaveCount(1)
  await expect(work.locator('[name=need]')).toHaveValue('')
  await expect(note).toHaveValue('Vi snakker om support')
  await expect(call.getByRole('button', { name: 'Endre svar' })).toBeVisible()
})
