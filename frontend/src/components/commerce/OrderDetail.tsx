import { useState, type FormEvent } from 'react'
import { ArrowUpRight, Check, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  commerceDate,
  commerceMoney,
  commerceRequest,
  billingLabels,
  orderStatusLabels,
  orderNumber,
  useCommerce,
  type CommerceProps,
  type Order,
  type OrderStatus,
} from '@/lib/commerce'
import { CommerceError, CommerceLoading, OrderBadge, OrderTotals, localDateInput } from './shared'
import { OrderForm } from './OrderForm'
import { osloInputToIso } from '@/components/activity/dates'

export function OrderDetail({
  orderId,
  onChanged,
  ...props
}: CommerceProps & { orderId: string; onChanged: () => void }) {
  const [revision, setRevision] = useState(0)
  const result = useCommerce<Order>(props.projectId, props.demo, '/orders/' + orderId, revision)
  const [editing, setEditing] = useState(false)
  const [transition, setTransition] = useState<OrderStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const order = result.data
  function changed() {
    setRevision((v) => v + 1)
    onChanged()
    setEditing(false)
    setTransition(null)
  }
  async function changeStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!order || !transition || busy) return
    const data = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      await commerceRequest(props.projectId, props.demo, `/orders/${order.id}/transition`, {
        method: 'POST',
        body: JSON.stringify({
          version: order.version,
          status: transition,
          evidence: String(data.get('evidence')).trim(),
        }),
      })
      changed()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kunne ikke endre status.')
    } finally {
      setBusy(false)
    }
  }
  if (result.error)
    return <CommerceError message={result.error} retry={() => setRevision((v) => v + 1)} />
  if (!order) return <CommerceLoading />
  if (editing)
    return (
      <div className="commerce-detail">
        <Button variant="ghost" onClick={() => setEditing(false)}>
          Tilbake til ordren
        </Button>
        {order.status === 'draft' ? (
          <OrderForm {...props} order={order} onSaved={changed} />
        ) : (
          <OrderFollowUpForm
            projectId={props.projectId}
            demo={props.demo}
            order={order}
            onSaved={changed}
          />
        )}
      </div>
    )
  const next = (
    { draft: 'offered', offered: 'customer_confirmed', customer_confirmed: 'completed' } as Partial<
      Record<OrderStatus, OrderStatus>
    >
  )[order.status]
  const nextLabel = (
    {
      offered: 'Registrer tilbud',
      customer_confirmed: 'Registrer kundens bekreftelse',
      completed: 'Marker fullført',
    } as Partial<Record<OrderStatus, string>>
  )[next || 'draft']
  return (
    <div className="commerce-workspace commerce-detail">
      <div className="commerce-detail-heading">
        <div>
          <h3>{order.customer.company}</h3>
          <small className="commerce-muted">
            {order.customer.contact || 'Ingen kontaktperson'} · {orderNumber(order)}
          </small>
        </div>
        <OrderBadge status={order.status} />
      </div>
      <dl className="commerce-detail-facts">
        <div>
          <dt>Telefon</dt>
          <dd>{order.customer.phone || 'Ikke registrert'}</dd>
        </div>
        <div>
          <dt>Opprettet</dt>
          <dd>{commerceDate(order.created_at)}</dd>
        </div>
        <div>
          <dt>Kundens bekreftelse</dt>
          <dd>{commerceDate(order.confirmed_at)}</dd>
        </div>
        <div>
          <dt>Neste oppfølging</dt>
          <dd>{commerceDate(order.due_at)}</dd>
        </div>
      </dl>
      <ul className="commerce-detail-items">
        {order.items.map((item, index) => (
          <li key={index}>
            <div>
              {item.kind === 'agreement' ? item.name : `${item.quantity} × ${item.name}`}
              <small>
                {item.kind !== 'agreement' && <>{item.sku || 'Uten varenummer'} · </>}
                {billingLabels[item.billing_interval]} ·{' '}
                {item.price_includes_vat ? 'inkl.' : 'ekskl.'} mva.
              </small>
            </div>
            <strong>{commerceMoney(item.line_total_ore)}</strong>
          </li>
        ))}
      </ul>
      <OrderTotals totals={order.totals} />
      {order.note && (
        <div>
          <h4>Internt notat</h4>
          <p className="commerce-note" style={{ whiteSpace: 'pre-wrap' }}>
            {order.note}
          </p>
        </div>
      )}
      <div className="commerce-alert-note">
        Tilbud og kundesvar registreres manuelt. Statusendringer sender ingen meldinger eller ordre
        til eksterne leverandører. Provisjon håndteres separat under Salg og opptjening.
      </div>
      <div className="commerce-actions">
        {props.onLead && (
          <Button variant="outline" size="sm" onClick={() => props.onLead?.(order.lead_id)}>
            Åpne kundekort
            <ArrowUpRight />
          </Button>
        )}
        {(order.can_manage ?? order.can_edit) &&
          !['completed', 'cancelled'].includes(order.status) && (
            <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
              <Pencil />
              {order.status === 'draft' ? 'Endre utkast' : 'Endre oppfølging'}
            </Button>
          )}
        {(order.can_manage ?? order.can_edit) && next && (
          <Button
            size="sm"
            onClick={() => {
              setError('')
              setTransition(next)
            }}
          >
            <Check />
            {nextLabel}
          </Button>
        )}
        {(order.can_manage ?? order.can_edit) &&
          !['completed', 'cancelled'].includes(order.status) && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setError('')
                setTransition('cancelled')
              }}
            >
              Kanseller ordre
            </Button>
          )}
      </div>
      {transition && (
        <form className="commerce-form" onSubmit={changeStatus}>
          <label>
            {transition === 'cancelled'
              ? 'Begrunnelse for kansellering'
              : 'Dokumentasjon for statusendringen'}
            <textarea
              name="evidence"
              required
              minLength={3}
              maxLength={2000}
              autoFocus
              placeholder={
                transition === 'customer_confirmed'
                  ? 'Hvordan og når bekreftet kunden? Oppgi en etterprøvbar referanse.'
                  : 'Beskriv hva som er utført og hvor det kan dokumenteres.'
              }
            />
          </label>
          <p className="commerce-note">
            Ny status: {orderStatusLabels[transition]}. Opplysningene lagres i ordrehistorikken.
          </p>
          {error && <CommerceError message={error} />}
          <div className="commerce-actions">
            <Button disabled={busy}>{busy ? 'Lagrer …' : 'Bekreft statusendring'}</Button>
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => setTransition(null)}
            >
              Avbryt
            </Button>
          </div>
        </form>
      )}
      <details>
        <summary className="commerce-muted" style={{ cursor: 'pointer' }}>
          Ordrehistorikk
        </summary>
        {order.messages?.length ? (
          <div className="commerce-messages">
            {order.messages.map((message) => (
              <article className="commerce-message" key={message.id}>
                <header>
                  <strong>
                    {message.direction === 'inbound'
                      ? 'Registrert kundesvar'
                      : message.direction === 'outbound'
                        ? 'Registrert utgående melding'
                        : 'Internt notat'}
                  </strong>
                  <time>{commerceDate(message.occurred_at)}</time>
                </header>
                <p>{message.body}</p>
                {message.evidence && <small>Dokumentasjon: {message.evidence}</small>}
              </article>
            ))}
          </div>
        ) : (
          <p className="commerce-note">Ingen meldinger registrert.</p>
        )}
      </details>
    </div>
  )
}

function OrderFollowUpForm({
  projectId,
  demo,
  order,
  onSaved,
}: {
  projectId: string
  demo: boolean
  order: Order
  onSaved: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const data = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      await commerceRequest(projectId, demo, `/orders/${order.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          version: order.version,
          note: String(data.get('note')).trim(),
          due_at: data.get('due') ? osloInputToIso(String(data.get('due'))) : null,
        }),
      })
      onSaved()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kunne ikke oppdatere oppfølgingen.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="commerce-form" onSubmit={save}>
      <label>
        Oppfølgingstidspunkt
        <input type="datetime-local" name="due" defaultValue={localDateInput(order.due_at)} />
        <small>Tidspunktet er i norsk tid, slik som i kalenderen.</small>
      </label>
      <label>
        Internt notat
        <textarea name="note" maxLength={4000} defaultValue={order.note} />
      </label>
      {error && <CommerceError message={error} />}
      <Button disabled={busy}>{busy ? 'Lagrer …' : 'Lagre oppfølging'}</Button>
    </form>
  )
}
