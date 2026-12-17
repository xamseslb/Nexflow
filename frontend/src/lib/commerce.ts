// Avtale-/ordrekontrakter, visningshjelpere, forespørsler og isolert demodata.
// commerceRequest velger API eller demo; backend eier produksjonens statusoverganger.

import { useEffect, useState } from 'react'
import { request } from './api'
import type { Lead, Sale } from './crmTypes'
import { demoLeads, demoProducts } from '@/demo/workspace'
import { discountSavings, validDiscount } from './discounts'

// SEKSJON: API-kontrakter. Behold navn/statusverdier i samsvar med backend/commerce_schemas.py.
export type BillingInterval = 'one_time' | 'monthly' | 'yearly'
export type OrderStatus = 'draft' | 'offered' | 'customer_confirmed' | 'completed' | 'cancelled'
export type CatalogProduct = {
  id: string
  name: string
  sku: string
  description: string
  category: string
  price_ore: number
  price_includes_vat: boolean
  billing_interval: BillingInterval
  active: boolean
  is_package?: boolean
  maintenance_price_ore?: number
  payment_terms?: number[]
  hub_bps: number
  seller_bps: number
  rule_version: number
}
export type OrderItem = {
  product_id: string | null
  kind?: 'agreement'
  component?: 'website' | 'maintenance'
  name: string
  sku: string
  quantity: number
  unit_price_ore: number
  original_unit_price_ore?: number
  discount_percent?: number
  discount_ore?: number
  discount_reason?: string
  line_total_ore: number
  billing_interval: BillingInterval
  price_includes_vat: boolean
}
export type OrderMessage = {
  id: string
  direction: 'internal' | 'inbound' | 'outbound'
  body: string
  evidence: string
  occurred_at: string
  created_at: string
}
export type Order = {
  payment_months?: number
  id: string
  number: number | string
  lead_id: string
  customer: { company: string; contact: string; phone: string; city: string }
  seller_id: string
  status: OrderStatus
  items: OrderItem[]
  total_ore: number
  totals: Record<BillingInterval, number>
  note: string
  due_at: string | null
  created_at: string
  updated_at: string
  offered_at: string | null
  confirmed_at: string | null
  completed_at: string | null
  version: number
  can_edit: boolean
  can_manage?: boolean
  review_required?: boolean
  reviewed_at?: string | null
  reviewed_by?: string | null
  review_note?: string | null
  can_review?: boolean
  signing_status?: 'not_connected' | 'legacy_record'
  messages?: OrderMessage[]
  latest_message?: OrderMessage | null
  message_count?: number
  earlier_messages?: boolean
}
export type OrderPage = {
  items: Order[]
  total: number
  limit: number
  offset: number
  summary?: Record<OrderStatus | 'overdue' | 'replied', number>
}
export type CommerceProps = {
  projectId: string
  role: string
  demo: boolean
  leads: Lead[]
  onLead?: (id: string) => void
  onAgreementChanged?: () => void
}

export const orderStatusLabels: Record<OrderStatus, string> = {
  draft: 'Utkast',
  offered: 'Venter på kundens svar',
  customer_confirmed: 'Bekreftet av kunden',
  completed: 'Fullført',
  cancelled: 'Kansellert',
}
export const billingLabels: Record<BillingInterval, string> = {
  one_time: 'Engangsbeløp',
  monthly: 'Per måned',
  yearly: 'Per år',
}
export const commerceMoney = (ore: number) =>
  new Intl.NumberFormat('nb-NO', {
    style: 'currency',
    currency: 'NOK',
    maximumFractionDigits: 2,
  }).format(ore / 100)
export const commerceDate = (value: string | null | undefined) =>
  value
    ? new Date(value).toLocaleString('nb-NO', {
        dateStyle: 'short',
        timeStyle: 'short',
        timeZone: 'Europe/Oslo',
      })
    : 'Ikke registrert'
export const orderNumber = (order: Pick<Order, 'number'>) =>
  '#' + String(order.number).padStart(5, '0')
export const orderOverdue = (order: Order) =>
  !!order.due_at &&
  !['completed', 'cancelled'].includes(order.status) &&
  new Date(order.due_at).getTime() < Date.now()

// A request is identified by project, mode and URL. Old data disappears immediately on a
// project change, and an aborted response cannot repopulate another customer's workspace.
// SEKSJON: Forespørsler og oppfriskning for produksjons- og demovisning.
export function useCommerce<T>(projectId: string, demo: boolean, path: string, revision = 0) {
  const key = `${projectId}:${demo}:${path}:${revision}`
  const [result, setResult] = useState<{ key: string; data?: T; error?: string }>()
  useEffect(() => {
    const controller = new AbortController()
    commerceRequest<T>(projectId, demo, path, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setResult({ key, data })
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          setResult({
            key,
            error: error instanceof Error ? error.message : 'Kunne ikke hente opplysningene.',
          })
      })
    return () => controller.abort()
  }, [projectId, demo, path, key])
  return result?.key === key ? result : { key }
}

export async function commerceRequest<T>(
  projectId: string,
  demo: boolean,
  path: string,
  options: RequestInit = {},
  leads: Lead[] = [],
): Promise<T> {
  if (!demo) return request<T>(`/projects/${projectId}${path}`, options)
  return demoRequest(projectId, path, options, leads) as T
}

// Both order entry points submit catalog IDs. The API calculates the price and
// applies the same review requirement regardless of where the draft originated.
export function createPackageDraft(
  projectId: string,
  demo: boolean,
  leads: Lead[],
  draft: {
    customer: string
    productId: string
    key: string
    discount: number
    discountReason: string
    paymentMonths: number
    note: string
  },
) {
  return commerceRequest<Order>(
    projectId,
    demo,
    '/orders',
    {
      method: 'POST',
      body: JSON.stringify({
        lead_id: draft.customer,
        idempotency_key: draft.key,
        items: [
          {
            product_id: draft.productId,
            quantity: 1,
            discount_percent: draft.discount,
            discount_reason: draft.discount ? draft.discountReason : '',
          },
        ],
        note: draft.note,
        due_at: null,
        payment_months: draft.paymentMonths,
      }),
    },
    leads,
  )
}

// The demonstration is a separate, memory-only store. It cannot write to the real API,
// and its fabricated records are never used as a fallback when a production request fails.
const demonstration = new Map<string, { catalog: CatalogProduct[]; orders: Order[] }>()
// SEKSJON: Fiktiv ordretilstand. Ingen handlinger under denne grensen lagrer til API-et.
export function resetCommerceDemo() {
  demonstration.clear()
}
function demoStore(projectId: string) {
  let store = demonstration.get(projectId)
  if (!store) {
    const catalog: CatalogProduct[] =
      projectId === 'demo-1'
        ? demoProducts.map((p, i) => ({
            ...p,
            sku: `DEMO-${i + 1}`,
            category: 'Digitale tjenester',
            description: 'Fiktivt eksempelprodukt for demonstrasjon av tilbud og ordre.',
            billing_interval: 'one_time',
            price_includes_vat: true,
            active: true,
            hub_bps: 2000,
            seller_bps: 1000,
            rule_version: 1,
          }))
        : []
    store = { catalog, orders: [] }
    demonstration.set(projectId, store)
    if (catalog.length) {
      const statuses: OrderStatus[] = ['offered', 'customer_confirmed', 'draft']
      const exampleCustomers = [demoLeads[0], demoLeads[5], demoLeads[2]]
      exampleCustomers.forEach((lead, i) => {
        const created = new Date(Date.now() - (i + 1) * 86400000).toISOString()
        const product = catalog[0]
        store!.orders.push({
          id: `demo-order-${i + 1}`,
          number: i + 1,
          lead_id: lead.id,
          customer: {
            company: lead.company,
            contact: lead.contact,
            phone: lead.phone,
            city: lead.city,
          },
          seller_id: 'demo',
          status: statuses[i],
          items: [
            {
              product_id: product.id,
              name: product.name,
              sku: product.sku,
              quantity: 1,
              unit_price_ore: product.price_ore,
              line_total_ore: product.price_ore,
              billing_interval: product.billing_interval,
              price_includes_vat: true,
            },
          ],
          total_ore: product.price_ore,
          totals: { one_time: product.price_ore, monthly: 0, yearly: 0 },
          note: '',
          due_at: i === 0 ? new Date(Date.now() - 3600000).toISOString() : null,
          created_at: created,
          updated_at: created,
          offered_at: i < 2 ? created : null,
          confirmed_at: i === 1 ? created : null,
          completed_at: null,
          version: 1,
          can_edit: statuses[i] === 'draft',
          can_manage: true,
          messages:
            i < 2
              ? [
                  {
                    id: `demo-message-${i}`,
                    direction: 'internal',
                    body: 'Eksempel: Tilbud gjennomgått med kunden. Avtal neste steg.',
                    evidence: '',
                    occurred_at: created,
                    created_at: created,
                  },
                ]
              : [],
        })
      })
    }
  }
  return store
}

function demoRequest(projectId: string, path: string, options: RequestInit, leads: Lead[]) {
  const store = demoStore(projectId)
  const url = new URL(path, 'https://demo.invalid')
  const body = typeof options.body === 'string' ? JSON.parse(options.body) : {}
  const method = options.method || 'GET'
  const parts = url.pathname.split('/').filter(Boolean)
  const stamp = new Date().toISOString()
  if (parts[0] === 'catalog') {
    if (method === 'GET') return structuredClone(store.catalog)
    if (method === 'POST') {
      const item = { ...body, id: crypto.randomUUID(), rule_version: 1 }
      store.catalog.push(item)
      return structuredClone(item)
    }
    const product = store.catalog.find((p) => p.id === parts[1])
    if (!product) throw new Error('Produktet finnes ikke.')
    if (product.rule_version !== body.expected_version)
      throw new Error('Produktet er endret. Last inn på nytt.')
    Object.assign(product, body, { rule_version: product.rule_version + 1 })
    return structuredClone(product)
  }
  if (parts.length === 1 && method === 'GET') {
    const search = (url.searchParams.get('search') || '').toLocaleLowerCase('nb-NO')
    const matching = store.orders.filter(
      (order) =>
        (!url.searchParams.get('lead_id') || order.lead_id === url.searchParams.get('lead_id')) &&
        `${order.customer.company} ${order.customer.contact} ${order.customer.phone} ${order.number}`
          .toLocaleLowerCase('nb-NO')
          .includes(search),
    )
    const summary = {
      draft: 0,
      offered: 0,
      customer_confirmed: 0,
      completed: 0,
      cancelled: 0,
      overdue: 0,
      replied: 0,
    }
    matching.forEach((order) => {
      summary[order.status]++
      if (orderOverdue(order)) summary.overdue++
      if (order.messages?.some((m) => m.direction === 'inbound')) summary.replied++
    })
    const status = url.searchParams.get('status')
    const filtered = matching.filter(
      (order) =>
        !status ||
        (status === 'overdue'
          ? orderOverdue(order)
          : status === 'replied'
            ? order.messages?.some((m) => m.direction === 'inbound')
            : order.status === status),
    )
    const sort = url.searchParams.get('sort') || 'created_at'
    const ascending = url.searchParams.get('direction') === 'asc'
    filtered.sort((a, b) => {
      const left =
        sort === 'customer'
          ? a.customer.company
          : sort === 'number'
            ? Number(a.number)
            : sort === 'due_at'
              ? a.due_at || '9999'
              : a.created_at
      const right =
        sort === 'customer'
          ? b.customer.company
          : sort === 'number'
            ? Number(b.number)
            : sort === 'due_at'
              ? b.due_at || '9999'
              : b.created_at
      const compared =
        typeof left === 'number' && typeof right === 'number'
          ? left - right
          : String(left).localeCompare(String(right), 'nb-NO')
      return ascending ? compared : -compared
    })
    const offset = Number(url.searchParams.get('offset') || 0)
    const limit = Number(url.searchParams.get('limit') || 50)
    return structuredClone({
      items: filtered.slice(offset, offset + limit).map((order) => ({
        ...order,
        latest_message: order.messages?.at(-1),
        message_count: order.messages?.length || 0,
      })),
      total: filtered.length,
      offset,
      limit,
      summary,
    })
  }
  if (parts.length === 1 && method === 'POST') {
    const lead = leads.find((l) => l.id === body.lead_id)
    if (!lead) throw new Error('Velg en kunde i prosjektet.')
    if (lead.blocked || lead.review_required) throw new Error('Kundekortet må godkjennes først.')
    const direct = parts[0] === 'agreements'
    const items: OrderItem[] = direct
      ? [
          { name: body.description, price: body.price_ore, interval: 'one_time' as const },
          {
            name: 'Månedlig drift og vedlikehold',
            price: body.monthly_price_ore,
            interval: 'monthly' as const,
          },
        ]
          .filter((item) => item.price > 0)
          .map((item) => ({
            product_id: null,
            kind: 'agreement',
            name: item.name,
            sku: '',
            quantity: 1,
            unit_price_ore: item.price,
            line_total_ore: item.price,
            billing_interval: item.interval,
            price_includes_vat: body.price_includes_vat,
          }))
      : makeDemoItems(body.items, store.catalog, Number(body.payment_months || 1))
    const totals = calculateTotals(items)
    const paymentMonths = body.payment_months ?? 1
    if (
      ![1, 6, 12, 24].includes(paymentMonths) ||
      (paymentMonths > 1 && totals.one_time < paymentMonths)
    )
      throw new Error('Delbetaling krever et engangsbeløp og 6, 12 eller 24 måneder.')
    const order: Order = {
      id: crypto.randomUUID(),
      number: store.orders.length + 1,
      lead_id: lead.id,
      customer: {
        company: lead.company,
        contact: lead.contact,
        phone: lead.phone,
        city: lead.city,
      },
      seller_id: 'demo',
      status: 'draft',
      review_required: true,
      can_review: true,
      reviewed_at: null,
      signing_status: 'not_connected',
      items,
      total_ore: Object.values(totals).reduce((a, b) => a + b, 0),
      totals,
      payment_months: paymentMonths,
      note: body.note || '',
      due_at: body.due_at || null,
      created_at: stamp,
      updated_at: stamp,
      offered_at: null,
      confirmed_at: null,
      completed_at: null,
      version: 1,
      can_edit: true,
      can_manage: true,
      messages: direct
        ? [
            {
              id: crypto.randomUUID(),
              direction: 'internal',
              body: 'Avtaleforslag registrert til lederkontroll',
              evidence: body.evidence,
              occurred_at: stamp,
              created_at: stamp,
            },
          ]
        : [],
    }
    store.orders.unshift(order)
    return structuredClone(order)
  }
  const order = store.orders.find((o) => o.id === parts[1])
  if (!order) throw new Error('Ordren finnes ikke.')
  if (method === 'GET' && parts[2] === 'messages') {
    const offset = Number(url.searchParams.get('offset') || 0)
    const limit = Number(url.searchParams.get('limit') || 50)
    const messages = [...(order.messages || [])].sort((a, b) =>
      b.occurred_at.localeCompare(a.occurred_at),
    )
    return structuredClone({
      items: messages.slice(offset, offset + limit),
      total: messages.length,
      limit,
      offset,
    })
  }
  if (method === 'GET') return structuredClone(order)
  if (parts[2] === 'messages') {
    const message: OrderMessage = {
      ...body,
      id: crypto.randomUUID(),
      occurred_at: body.occurred_at || stamp,
      created_at: stamp,
    }
    order.messages = [...(order.messages || []), message]
    return structuredClone(message)
  }
  if (body.version !== order.version) throw new Error('Ordren er endret. Last inn på nytt.')
  if (parts[2] === 'review') {
    if (order.status !== 'draft') throw new Error('Velg et åpent utkast.')
    order.reviewed_at = stamp
    order.reviewed_by = 'demo-me'
    order.review_note = body.evidence
    order.version += 1
    order.messages = [
      ...(order.messages || []),
      {
        id: crypto.randomUUID(),
        direction: 'internal',
        body: 'Lederkontroll godkjent – kundesignering gjenstår',
        evidence: body.evidence,
        occurred_at: stamp,
        created_at: stamp,
      },
    ]
    return structuredClone(order)
  }
  if (parts[2] === 'transition') {
    if (order.review_required && body.status !== 'cancelled') {
      if (!order.reviewed_at) throw new Error('Lederen må gjennomgå bestillingen først.')
      if (['customer_confirmed', 'completed'].includes(body.status))
        throw new Error('Kundesignering er ikke koblet til.')
    }
    const next: Record<OrderStatus, OrderStatus[]> = {
      draft: ['offered', 'cancelled'],
      offered: ['customer_confirmed', 'cancelled'],
      customer_confirmed: ['completed', 'cancelled'],
      completed: [],
      cancelled: [],
    }
    if (!next[order.status].includes(body.status))
      throw new Error('Denne statusendringen er ikke tilgjengelig.')
    order.status = body.status
    order.can_edit = body.status === 'draft'
    if (body.status === 'offered') order.offered_at = stamp
    if (body.status === 'customer_confirmed') order.confirmed_at = stamp
    if (body.status === 'completed') order.completed_at = stamp
    order.messages = [
      ...(order.messages || []),
      {
        id: crypto.randomUUID(),
        direction: 'internal',
        body: `Status endret til ${orderStatusLabels[order.status]}.`,
        evidence: body.evidence,
        occurred_at: stamp,
        created_at: stamp,
      },
    ]
  } else {
    if (['completed', 'cancelled'].includes(order.status)) throw new Error('Ordren er avsluttet.')
    if (body.items && order.status !== 'draft')
      throw new Error('Bare produktlinjer i utkast kan endres.')
    if (body.items) {
      const updatedItems = makeDemoItems(body.items, store.catalog, order.payment_months || 1)
      const months = order.payment_months ?? 1
      if (months > 1 && calculateTotals(updatedItems).one_time < months)
        throw new Error('Delbetaling krever et engangsbeløp som kan fordeles på alle avdragene.')
      if (JSON.stringify(updatedItems) !== JSON.stringify(order.items)) {
        order.reviewed_at = null
        order.reviewed_by = null
        order.review_note = null
      }
      order.items = updatedItems
      order.totals = calculateTotals(order.items)
      order.total_ore = Object.values(order.totals).reduce((sum, value) => sum + value, 0)
    }
    order.note = body.note ?? order.note
    order.due_at = body.due_at === undefined ? order.due_at : body.due_at
  }
  order.version++
  order.updated_at = stamp
  return structuredClone(order)
}
function makeDemoItems(
  items: {
    product_id: string
    quantity: number
    discount_percent?: number
    discount_reason?: string
  }[],
  catalog: CatalogProduct[],
  months = 1,
): OrderItem[] {
  return items.flatMap((item): OrderItem[] => {
    const product = catalog.find((p) => p.id === item.product_id && p.active)
    if (!product) throw new Error('Produktet er ikke tilgjengelig.')
    const percent = item.discount_percent || 0
    if (!validDiscount(percent) || (percent > 0 && !product.is_package))
      throw new Error('Velg 5–99 % rabatt på en nettsidepakke.')
    const savings = discountSavings(product.price_ore, percent)
    if (product.price_ore - savings < 1)
      throw new Error('Nettsideprisen etter rabatt må være minst ett øre.')
    if (
      product.is_package &&
      (items.length !== 1 ||
        item.quantity !== 1 ||
        !(product.payment_terms || [1, 6, 12, 24]).includes(months))
    )
      throw new Error('Velg én pakke og en tilgjengelig betalingsmåte.')
    const row: OrderItem = {
      component: product.is_package ? 'website' : undefined,
      product_id: product.id,
      name: product.name,
      sku: product.sku,
      quantity: item.quantity,
      unit_price_ore: product.price_ore,
      line_total_ore: product.price_ore * item.quantity,
      billing_interval: product.billing_interval,
      price_includes_vat: product.price_includes_vat,
    }
    const rows: OrderItem[] =
      product.is_package && product.maintenance_price_ore
        ? [
            row,
            {
              ...row,
              component: 'maintenance',
              name: `Vedlikehold – ${product.name}`,
              unit_price_ore: product.maintenance_price_ore,
              line_total_ore: product.maintenance_price_ore,
              billing_interval: 'monthly',
            },
          ]
        : [row]
    if (percent)
      Object.assign(row, {
        original_unit_price_ore: product.price_ore,
        discount_percent: percent,
        discount_ore: savings,
        discount_reason: (item.discount_reason || '').trim(),
        unit_price_ore: product.price_ore - savings,
        line_total_ore: product.price_ore - savings,
      })
    return rows
  })
}
// SEKSJON: Delte visningshjelpere. Engangsbeløp og abonnement skal ikke vises som én pris.
export function calculateTotals(items: Pick<OrderItem, 'billing_interval' | 'line_total_ore'>[]) {
  return items.reduce(
    (totals, item) => {
      totals[item.billing_interval] += item.line_total_ore
      return totals
    },
    { one_time: 0, monthly: 0, yearly: 0 },
  )
}

// Match the database customer-status trigger in the isolated demo store.
export function syncDemoAgreementLeads(projectId: string, leads: Lead[], sales: Sale[]) {
  const orders = demoStore(projectId).orders
  return leads.map((lead) => {
    const related = orders.filter((order) => order.lead_id === lead.id)
    const won = related.some((order) => ['customer_confirmed', 'completed'].includes(order.status))
    if (won) return { ...lead, status: 'sold', callback_at: null }
    if (
      lead.status === 'sold' &&
      related.some((order) => order.confirmed_at && order.status === 'cancelled') &&
      !sales.some((sale) => sale.lead_id === lead.id)
    )
      return { ...lead, status: 'new' }
    return lead
  })
}
