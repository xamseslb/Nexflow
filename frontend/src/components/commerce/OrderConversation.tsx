// Manuell journal for notater og kundesvar knyttet til én avtale/ordre.
// Lagring her sender ikke SMS eller e-post til kunden.

import { useState, type FormEvent } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  commerceDate,
  commerceRequest,
  orderNumber,
  useCommerce,
  type CommerceProps,
  type Order,
  type OrderMessage,
} from '@/lib/commerce'
import { CommerceError, CommerceLoading } from './shared'
import { osloInputToIso } from '@/components/activity/dates'
export function OrderConversation({
  order,
  revision,
  onChanged,
  onOrder,
  projectId,
  demo,
}: CommerceProps & {
  order: Order
  revision: number
  onChanged: () => void
  onOrder?: () => void
}) {
  const [page, setPage] = useState(0)
  const messages = useCommerce<{ items: OrderMessage[]; total: number }>(
    projectId,
    demo,
    `/orders/${order.id}/messages?limit=50&offset=${page * 50}`,
    revision,
  )
  return (
    <>
      <div className="commerce-detail-heading">
        <div>
          <h3>{order.customer.company}</h3>
          <small className="commerce-muted">
            {orderNumber(order)} · {order.customer.contact || 'Ingen kontaktperson'}
          </small>
        </div>
        {onOrder && (
          <Button variant="outline" size="sm" onClick={onOrder}>
            Åpne ordre
            <ArrowUpRight />
          </Button>
        )}
      </div>
      {messages.error ? (
        <CommerceError message={messages.error} retry={onChanged} />
      ) : !messages.data ? (
        <CommerceLoading />
      ) : (
        <>
          {messages.data.total > 50 && (
            <div className="commerce-pagination">
              <Button
                variant="ghost"
                size="sm"
                disabled={(page + 1) * 50 >= messages.data.total}
                onClick={() => setPage((v) => v + 1)}
              >
                Eldre meldinger
              </Button>
              <span>
                {page * 50 + 1}–{Math.min((page + 1) * 50, messages.data.total)} av{' '}
                {messages.data.total}
              </span>
              <Button
                variant="ghost"
                size="sm"
                disabled={page === 0}
                onClick={() => setPage((v) => v - 1)}
              >
                Nyere meldinger
              </Button>
            </div>
          )}
          <div className="commerce-messages" aria-label="Meldingshistorikk">
            {messages.data.items.length ? (
              [...messages.data.items].reverse().map((message) => (
                <article
                  className="commerce-message"
                  data-kind={message.direction === 'inbound' ? 'customer_response' : 'internal'}
                  key={message.id}
                >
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
              ))
            ) : (
              <p className="commerce-note">Ingen meldinger er registrert for denne ordren.</p>
            )}
          </div>
        </>
      )}
      {(order.can_manage ?? order.can_edit) && (
        <MessageForm
          key={`${order.id}:${revision}`}
          projectId={projectId}
          demo={demo}
          orderId={order.id}
          onSaved={() => {
            setPage(0)
            onChanged()
          }}
        />
      )}
    </>
  )
}
function MessageForm({
  projectId,
  demo,
  orderId,
  onSaved,
}: {
  projectId: string
  demo: boolean
  orderId: string
  onSaved: () => void
}) {
  const [direction, setDirection] = useState<OrderMessage['direction']>('internal')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [idempotencyKey] = useState(() => crypto.randomUUID())
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const data = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      await commerceRequest(projectId, demo, `/orders/${orderId}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          direction,
          body: String(data.get('body')).trim(),
          evidence: String(data.get('evidence') || '').trim(),
          ...(data.get('occurred')
            ? { occurred_at: osloInputToIso(String(data.get('occurred'))) }
            : {}),
          idempotency_key: idempotencyKey,
        }),
      })
      onSaved()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kunne ikke lagre meldingen.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="commerce-form crm-commerce-form" onSubmit={submit}>
      <label>
        Registrer i historikken
        <select
          value={direction}
          onChange={(e) => setDirection(e.target.value as OrderMessage['direction'])}
        >
          <option value="internal">Internt notat</option>
          <option value="inbound">Kundesvar mottatt i annen kanal</option>
          <option value="outbound">Melding sendt i annen kanal</option>
        </select>
      </label>
      <label>
        {direction === 'internal' ? 'Notat' : 'Meldingsinnhold'}
        <textarea
          name="body"
          required
          maxLength={8000}
          placeholder={
            direction === 'internal'
              ? 'Skriv avklaringer og neste steg …'
              : 'Gjengi meldingen slik den ble sendt eller mottatt …'
          }
        />
      </label>
      {direction !== 'internal' && (
        <>
          <label>
            Kilde og dokumentasjon
            <input
              name="evidence"
              required
              minLength={3}
              maxLength={2000}
              placeholder="For eksempel e-post, dato og referanse"
            />
          </label>
          <label>
            Tidspunkt i enhetens tidssone
            <input name="occurred" type="datetime-local" />
          </label>
          <p className="commerce-note">
            Registrering av et svar bekrefter ikke ordren automatisk. Bruk «Registrer kundens
            bekreftelse» på ordren når du har dokumentasjonen.
          </p>
        </>
      )}
      {error && <CommerceError message={error} />}
      <div className="commerce-form-actions">
        <small className="commerce-muted">
          {direction === 'internal'
            ? 'Synlig for dem som har tilgang til ordren.'
            : 'Lagres som en manuell registrering.'}
        </small>
        <Button disabled={busy}>{busy ? 'Lagrer …' : 'Lagre i historikken'}</Button>
      </div>
    </form>
  )
}
