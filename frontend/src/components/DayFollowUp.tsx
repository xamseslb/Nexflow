// Dagens innganger til tilbakekallinger og ordre som trenger oppfølging.
// Bruker callback-handlinger for å åpne riktig arbeidsområde.

import { ArrowRight, Bell, CalendarClock } from 'lucide-react'
import { useCommerce, type OrderPage } from '@/lib/commerce'
import type { Lead } from '@/lib/crmTypes'

/** Attention cards link to source records. Counts remain unknown when the API fails. */
export function DayFollowUp({
  projectId,
  demo,
  leads,
  onCustomer,
  onOrders,
}: {
  projectId: string
  demo: boolean
  leads: Lead[]
  onCustomer: (id: string) => void
  onOrders: () => void
}) {
  const { data, error } = useCommerce<OrderPage>(
    projectId,
    demo,
    '/orders?status=overdue&limit=2&offset=0',
  )
  const next = leads
    .filter((lead) => lead.callback_at && lead.status === 'callback' && !lead.blocked)
    .sort((a, b) => a.callback_at!.localeCompare(b.callback_at!))[0]
  return (
    <div className="day-attention">
      <section className="next-callback">
        <CalendarClock size={19} />
        <div>
          <span className="eyebrow">DIN NESTE TILBAKEKALLING</span>
          {next ? (
            <button onClick={() => onCustomer(next.id)}>
              <strong>{next.company}</strong>
              <span>
                {new Date(next.callback_at!).toLocaleString('nb-NO', {
                  day: 'numeric',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                  timeZone: 'Europe/Oslo',
                })}
                <ArrowRight size={16} />
              </span>
            </button>
          ) : (
            <>
              <strong>Ingen tilbakekalling planlagt</strong>
              <p>Avtal neste tidspunkt fra kundekortet.</p>
            </>
          )}
        </div>
      </section>
      <section className={'order-attention' + (data?.total ? ' has-attention' : '')}>
        <Bell size={18} />
        <div>
          <span className="eyebrow">ORDRE SOM TRENGER OPPFØLGING</span>
          {error ? (
            <p>
              Kunne ikke hente ordrevarsler. <button onClick={onOrders}>Åpne ordre</button>
            </p>
          ) : !data ? (
            <p>Henter oppfølging…</p>
          ) : (
            <>
              <button onClick={onOrders}>
                <strong>
                  {data.total ? `${data.total} ordre har passert fristen` : 'Ingen forfalte ordre'}
                </strong>
                <ArrowRight size={16} />
              </button>
              <p>
                {data.items.length
                  ? data.items.map((order) => order.customer.company).join(' · ')
                  : 'Du finner tilbud og kundesvar under Ordre.'}
              </p>
            </>
          )}
        </div>
      </section>
    </div>
  )
}
