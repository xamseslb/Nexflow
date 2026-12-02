import { useEffect, useState, type FormEvent } from 'react'
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  MessageSquare,
  RefreshCw,
  Search,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import {
  commerceDate,
  commerceRequest,
  orderNumber,
  useCommerce,
  type CommerceProps,
  type Order,
  type OrderMessage,
  type OrderPage,
} from '@/lib/commerce'
import { CommerceEmpty, CommerceError, CommerceLoading, OrderBadge } from './shared'
import { OrderDetail } from './OrderDetail'
import './commerce.css'

const tabs = [
  { value: '', label: 'Alle' },
  { value: 'offered', label: 'Venter på svar' },
  { value: 'replied', label: 'Har kundesvar' },
  { value: 'customer_confirmed', label: 'Bekreftet' },
  { value: 'completed', label: 'Fullført' },
]

export function ConversationInbox(props: CommerceProps) {
  const [revision, setRevision] = useState(0)
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(0)
  const [selected, setSelected] = useState<string | null>(null)
  const [detail, setDetail] = useState<string | null>(null)
  useEffect(() => {
    // Do not clear a freshly opened conversation on the initial empty-search render.
    if (query === search) return
    const timer = window.setTimeout(() => {
      setSearch(query)
      setPage(0)
      setSelected(null)
    }, 250)
    return () => clearTimeout(timer)
  }, [query, search])
  const params = new URLSearchParams({ search, status, limit: '50', offset: String(page * 50) })
  const result = useCommerce<OrderPage>(props.projectId, props.demo, '/inbox?' + params, revision)
  const summary = result.data?.summary
  const refresh = () => {
    setRevision((v) => v + 1)
    props.onAgreementChanged?.()
  }
  const customerLink = props.onLead
    ? (id: string) => {
        setDetail(null)
        props.onLead?.(id)
      }
    : undefined
  const active = result.data?.items.find((item) => item.id === selected)
  function count(value: string) {
    if (!summary) return '—'
    if (value) return summary[value as keyof typeof summary] ?? 0
    return (
      summary.draft +
      summary.offered +
      summary.customer_confirmed +
      summary.completed +
      summary.cancelled
    )
  }
  return (
    <section className="commerce-workspace" aria-label="Tilbudsinnboks">
      <div className="commerce-heading">
        <div>
          <h2>Tilbud og kundesvar</h2>
          <p>Samlet historikk for oppfølgingen av hver ordre.</p>
        </div>
        <Button variant="ghost" size="icon" aria-label="Oppdater innboks" onClick={refresh}>
          <RefreshCw />
        </Button>
      </div>
      <div className="commerce-alert-note" style={{ marginBottom: 20 }}>
        Meldingsintegrasjonen er ikke koblet til ennå. Du kan føre interne notater og dokumentere
        meldinger eller kundesvar mottatt i andre kanaler.
      </div>
      <div className="commerce-toolbar">
        <label className="commerce-search">
          <Search />
          <input
            aria-label="Søk i tilbudsinnboksen"
            placeholder="Søk etter kunde, telefon eller ordre …"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>
      <div className="commerce-tabs" aria-label="Filtrer tilbudsinnboksen">
        {tabs.map((tab) => (
          <button
            key={tab.value}
            aria-pressed={status === tab.value}
            onClick={() => {
              setStatus(tab.value)
              setPage(0)
              setSelected(null)
            }}
          >
            {tab.label}
            <span>{count(tab.value)}</span>
          </button>
        ))}
      </div>
      {result.error ? (
        <CommerceError message={result.error} retry={refresh} />
      ) : !result.data ? (
        <CommerceLoading />
      ) : !result.data.items.length ? (
        <CommerceEmpty title="Ingen samtaler i utvalget">
          Opprett en ordre for å samle tilbudsnotater og kundesvar, eller velg et annet filter.
        </CommerceEmpty>
      ) : (
        <>
          <div className="commerce-inbox">
            <div className="commerce-threads" aria-label="Tilbudssamtaler">
              {result.data.items.map((order) => (
                <button
                  key={order.id}
                  className="commerce-thread"
                  aria-pressed={order.id === selected}
                  onClick={() => setSelected(order.id)}
                >
                  <strong>{order.customer.company}</strong>
                  <p>
                    {order.latest_message?.body || order.items.map((item) => item.name).join(' + ')}
                  </p>
                  <div className="commerce-thread-meta">
                    <OrderBadge status={order.status} />
                    <span>{orderNumber(order)}</span>
                    <time>
                      {commerceDate(order.latest_message?.occurred_at || order.updated_at)}
                    </time>
                  </div>
                </button>
              ))}
            </div>
            <div className="commerce-conversation">
              {active ? (
                <Conversation
                  key={active.id}
                  {...props}
                  order={active}
                  revision={revision}
                  onChanged={refresh}
                  onOrder={() => setDetail(active.id)}
                />
              ) : (
                <div className="commerce-state" style={{ border: 0, marginTop: 90 }}>
                  <MessageSquare size={28} />
                  <h3>Velg en samtale</h3>
                  <p>
                    Se tidligere avklaringer, dokumenter kundens svar og hold neste steg samlet.
                  </p>
                </div>
              )}
            </div>
          </div>
          <div className="commerce-pagination">
            <span>
              {page * 50 + 1}–{Math.min((page + 1) * 50, result.data.total)} av {result.data.total}{' '}
              samtaler
            </span>
            <div>
              <Button
                variant="outline"
                size="icon"
                disabled={page === 0}
                aria-label="Forrige side i innboksen"
                onClick={() => {
                  setPage((v) => v - 1)
                  setSelected(null)
                }}
              >
                <ChevronLeft />
              </Button>
              <Button
                variant="outline"
                size="icon"
                disabled={(page + 1) * 50 >= result.data.total}
                aria-label="Neste side i innboksen"
                onClick={() => {
                  setPage((v) => v + 1)
                  setSelected(null)
                }}
              >
                <ChevronRight />
              </Button>
            </div>
          </div>
        </>
      )}
      <Dialog
        open={!!detail}
        onOpenChange={(open) => {
          if (!open) setDetail(null)
        }}
        title="Ordredetaljer"
        description="Produkter, dokumentert kundebekreftelse og oppfølging."
      >
        {detail && (
          <OrderDetail
            key={detail}
            {...props}
            onLead={customerLink}
            orderId={detail}
            onChanged={refresh}
          />
        )}
      </Dialog>
    </section>
  )
}

function Conversation({
  order,
  revision,
  onChanged,
  onOrder,
  projectId,
  demo,
}: CommerceProps & { order: Order; revision: number; onChanged: () => void; onOrder: () => void }) {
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
        <Button variant="outline" size="sm" onClick={onOrder}>
          Åpne ordre
          <ArrowUpRight />
        </Button>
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
            ? { occurred_at: new Date(String(data.get('occurred'))).toISOString() }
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
    <form className="commerce-form" onSubmit={submit}>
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
