// Felles presentasjon for avtaler: statuser, tomtilstander, feil, summer og datoer.
// Summering holder betalingsintervaller adskilt.

import { Inbox, RefreshCw } from 'lucide-react'
import { osloParts } from '@/components/activity/dates'
import { Button } from '@/components/ui/button'
import {
  billingLabels,
  commerceMoney,
  orderStatusLabels,
  type BillingInterval,
  type OrderStatus,
} from '@/lib/commerce'

export function OrderBadge({ status }: { status: OrderStatus }) {
  return (
    <span className="commerce-status" data-status={status}>
      {orderStatusLabels[status]}
    </span>
  )
}
export function CommerceError({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div className="commerce-error" role="alert">
      {message}
      {retry && (
        <Button variant="ghost" size="sm" onClick={retry}>
          <RefreshCw />
          Prøv igjen
        </Button>
      )}
    </div>
  )
}
export function CommerceEmpty({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="commerce-state">
      <Inbox size={28} />
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  )
}
export function CommerceLoading() {
  return (
    <div className="commerce-state" role="status">
      Henter opplysninger …
    </div>
  )
}
export function OrderTotals({ totals }: { totals: Record<BillingInterval, number> }) {
  return (
    <div>
      {(Object.keys(billingLabels) as BillingInterval[])
        .filter((key) => totals[key] > 0)
        .map((key) => (
          <div className="commerce-total" key={key}>
            <span>{billingLabels[key]}</span>
            <strong>{commerceMoney(totals[key])}</strong>
          </div>
        ))}
    </div>
  )
}
export function localDateInput(value: string | null) {
  if (!value) return ''
  return osloParts(new Date(value))
}
export const operatorRoles = ['seller', 'booker', 'closer', 'leader', 'admin']
