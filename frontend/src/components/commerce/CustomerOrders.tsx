// Kundens avtaler og ordre, med valgfri detaljvisning inne i kundekortet.
// Brukes både i registeret og dialogen slik at historikken følger kunden.

import { useState } from 'react'
import { ArrowUpRight, ChevronLeft, ChevronRight, ClipboardList } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import type { Lead } from '@/lib/crmTypes'
import { OrderDetail } from './OrderDetail'
import { AgreementForm } from './AgreementForm'
import { commerceDate, orderNumber, useCommerce, type OrderPage } from '@/lib/commerce'
import { CommerceError, OrderBadge } from './shared'
import './commerce.css'

type Props = {
  role: string
  projectId: string
  leadId: string
  lead: Lead
  demo: boolean
  onOpenOrder: (id: string) => void
  onAgreementChanged?: () => void
  active?: boolean
  inlineDetails?: boolean
  hideCreate?: boolean
}

// Kept-alive customer pages do not make background requests while another workspace is open.
export function CustomerOrders({ active = true, ...props }: Props) {
  return active ? <CustomerOrderList key={`${props.projectId}:${props.leadId}`} {...props} /> : null
}

function CustomerOrderList({
  projectId,
  role,
  leadId,
  lead,
  demo,
  onOpenOrder,
  onAgreementChanged,
  inlineDetails = false,
  hideCreate = false,
}: Omit<Props, 'active'>) {
  const [detailId, setDetailId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [page, setPage] = useState(0)
  const [revision, setRevision] = useState(0)
  const params = new URLSearchParams({ lead_id: leadId, limit: '5', offset: String(page * 5) })
  const result = useCommerce<OrderPage>(projectId, demo, '/orders?' + params, revision)
  if (detailId && inlineDetails)
    return (
      <section className="commerce-workspace">
        <Button variant="ghost" size="sm" onClick={() => setDetailId(null)}>
          Tilbake til kundens avtaler
        </Button>
        <OrderDetail
          key={detailId}
          projectId={projectId}
          demo={demo}
          role={role}
          leads={[lead]}
          orderId={detailId}
          onChanged={() => {
            setRevision((v) => v + 1)
            onAgreementChanged?.()
          }}
        />
      </section>
    )
  return (
    <section
      className="commerce-workspace commerce-customer-orders crm-customer-orders"
      aria-label="Kundens ordre"
    >
      <h3>
        <ClipboardList size={16} />
        Inngåtte avtaler {result.data && <small>{result.data.total}</small>}
      </h3>
      {!hideCreate && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => setCreating(true)}
          disabled={lead.blocked || lead.review_required}
        >
          Registrer avtale
        </Button>
      )}
      <Dialog
        open={creating}
        onOpenChange={setCreating}
        title="Registrer avtale"
        description="Registrer nettsiden kunden har takket ja til, med avtalt pris."
      >
        <AgreementForm
          projectId={projectId}
          demo={demo}
          leads={[lead]}
          initialLeadId={leadId}
          onSaved={(order) => {
            onAgreementChanged?.()
            setCreating(false)
            setRevision((v) => v + 1)
            onOpenOrder(order.id)
          }}
        />
      </Dialog>
      {result.error ? (
        <CommerceError message={result.error} retry={() => setRevision((v) => v + 1)} />
      ) : !result.data ? (
        <p className="commerce-note" role="status">
          Henter kundens ordre …
        </p>
      ) : result.data.items.length ? (
        <>
          <ul>
            {result.data.items.map((order) => (
              <li key={order.id}>
                <button
                  className="commerce-customer-order"
                  onClick={() => (inlineDetails ? setDetailId(order.id) : onOpenOrder(order.id))}
                >
                  <div>
                    <strong>{orderNumber(order)}</strong>
                    <small>{order.items.map((item) => item.name).join(' + ')}</small>
                    <small>{commerceDate(order.created_at)}</small>
                  </div>
                  <span>
                    <OrderBadge status={order.status} />
                    <ArrowUpRight size={15} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {result.data.total > 5 && (
            <div className="commerce-pagination">
              <span>
                {page * 5 + 1}–{Math.min((page + 1) * 5, result.data.total)} av {result.data.total}
              </span>
              <div>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Forrige side med kundens ordre"
                  disabled={page === 0}
                  onClick={() => setPage((v) => v - 1)}
                >
                  <ChevronLeft />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Neste side med kundens ordre"
                  disabled={(page + 1) * 5 >= result.data.total}
                  onClick={() => setPage((v) => v + 1)}
                >
                  <ChevronRight />
                </Button>
              </div>
            </div>
          )}
        </>
      ) : (
        <p className="commerce-note">
          Ingen avtaler å vise for denne kunden. Tilgangen følger rollen din i prosjektet.
        </p>
      )}
    </section>
  )
}
