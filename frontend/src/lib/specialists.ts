import { request } from './api'
export type Referral = {
  can_manage?: boolean
  id: string
  lead_id: string
  service_id: string
  service_name: string
  customer: { company: string; industry: string; city: string }
  created_by: string
  assignee_id: string | null
  need: string
  question: string
  preferred_at: string | null
  preferred_note: string
  status: 'pending' | 'assigned' | 'done' | 'cancelled'
  resolution: string
  version: number
  created_at: string
}
export const referralLabels = {
  pending: 'Venter på fordeling',
  assigned: 'Tildelt spesialist',
  done: 'Fullført',
  cancelled: 'Avbrutt',
}
// Demo is session-only and deliberately separated from authenticated requests.
const demoRows = new Map<string, Referral[]>()
export async function specialistRequest<T>(
  project: string,
  demo: boolean,
  path: string,
  options: RequestInit = {},
  customer?: Referral['customer'],
  serviceName?: string,
): Promise<T> {
  if (!demo) return request<T>(`/projects/${project}/specialist-requests${path}`, options)
  const rows = demoRows.get(project) || []
  demoRows.set(project, rows)
  const body = options.body ? JSON.parse(String(options.body)) : {}
  if (options.method === 'POST') {
    const row: Referral = {
      ...body,
      id: crypto.randomUUID(),
      customer: customer!,
      service_name: serviceName!,
      can_manage: true,
      created_by: 'demo-me',
      assignee_id: null,
      status: 'pending',
      resolution: '',
      version: 1,
      created_at: new Date().toISOString(),
    }
    rows.push(row)
    return structuredClone(row) as T
  }
  if (options.method === 'PATCH') {
    const row = rows.find((r) => path === `/${r.id}`)
    if (!row || row.version !== body.expected_version)
      throw new Error('Forespørselen er endret. Oppdater før du lagrer.')
    Object.assign(row, body, { version: row.version + 1 })
    return structuredClone(row) as T
  }
  const query = new URLSearchParams(path.replace(/^\?/, ''))
  const page = Number(query.get('page') || 0)
  const visible = rows.filter(
    (r) =>
      (!query.get('lead_id') || r.lead_id === query.get('lead_id')) &&
      (query.get('status') === 'all' || ['pending', 'assigned'].includes(r.status)),
  )
  return structuredClone({
    items: visible.slice(page * 30, page * 30 + 30),
    has_more: visible.length > (page + 1) * 30,
  }) as T
}
