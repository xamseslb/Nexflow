// Laster grunnlistene for aktivt prosjekt slik at delte visninger får samme datagrunnlag.
// App.tsx håndterer prosjektbytte og avviser utdaterte svar.

import { request } from './api'
import type { Lead, Meeting, Sale } from './crmTypes'

// Product setup must not block the customer/agreement workspace.
export async function loadProjectRecords(id: string) {
  const root = `/projects/${id}`
  const [leads, sales, meetings] = await Promise.all([
    request<Lead[]>(`${root}/leads`),
    request<Sale[]>(`${root}/sales`),
    request<Meeting[]>(`${root}/meetings`),
  ])
  return { leads, sales, meetings }
}
