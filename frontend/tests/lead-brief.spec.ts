import { expect, test } from '@playwright/test'
import { leadBrief, phoneDescription, websitePhones } from '../src/lib/leadBrief'
import type { Lead } from '../src/lib/crmTypes'

const lead: Lead = {
  id: 'one',
  project_id: 'p',
  company: 'Eksempel AS',
  contact: '',
  phone: '+4722001122',
  kind: 'b2b',
  status: 'new',
  priority: 1,
  industry: 'Bygg',
  city: 'Oslo',
  summary: '',
  blocked: false,
  enrichment: {},
}

test('phone identity uses exact number evidence, never a company executive by proximity', () => {
  const candidate = {
    phone: '+4722001122',
    source_url: 'https://example.no/kontakt',
    contact_name: 'Ada Eksempel',
    contact_role: 'Salgssjef',
  }
  expect(
    leadBrief({ ...lead, phone: '22 00 11 22', enrichment: { website_phones: [candidate] } })
      .identity,
  ).toBe('Ada Eksempel · Salgssjef')
  expect(leadBrief({ ...lead, enrichment: { chief_executive: 'Bo Eksempel' } }).identity).toBe(
    'Eneste nummer som ble funnet',
  )
  expect(
    leadBrief({ ...lead, enrichment: { website_phones: [{ ...candidate, phone: '+4790000000' }] } })
      .identity,
  ).toBe('Kontaktperson ikke oppgitt')
  expect(websitePhones([{ ...candidate, source_url: 'javascript:alert(1)' }])).toEqual([])
  expect(phoneDescription({ phone: '+4722001122', source_url: 'https://example.no' }, 2)).toBe(
    'Kontaktperson ikke oppgitt',
  )
})

test('brief keeps the full text available while limiting the first scan to two short sentences', () => {
  const summary =
    'Leverer regnskap til små bedrifter. Har fem rådgivere i Oslo. Kunden vil bli kontaktet neste torsdag om et nytt tilbud.'
  const result = leadBrief({ ...lead, summary })
  expect(result.summary).toBe('Leverer regnskap til små bedrifter. Har fem rådgivere i Oslo.')
  expect(result.fullSummary).toBe(summary)
  expect(
    leadBrief({ ...lead, summary: 'Lang setning '.repeat(80) }).summary.length,
  ).toBeLessThanOrEqual(200)
  expect(leadBrief({ ...lead, phone: '' }).phone).toBe('')
})

test('lead opens with the number, contact context and a brief before collapsed details', async ({
  page,
}, testInfo) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Åpne demonstrasjon' }).click()
  await page.getByRole('button', { name: /Fjord & Form/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Fjord & Form', exact: true })
  const brief = dialog.getByRole('region', { name: 'Kort samtalegrunnlag' })
  await expect(brief).toBeVisible()
  await expect(brief).toContainText('Registrert kontakt: Emma Berg')
  await expect(brief.getByRole('heading', { name: 'Kort fortalt' })).toBeVisible()
  await expect(dialog.locator('details.business-facts')).not.toHaveAttribute('open')
  await expect(dialog.getByRole('button', { name: 'Simuler samtale', exact: true })).toBeEnabled()
  await page.screenshot({ path: testInfo.outputPath('quick-lead.png'), scale: 'css' })
})
