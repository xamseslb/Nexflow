// Intern kalkulator. Bare eksplisitt lagring oppretter et utkast; API-et fastsetter prisene.
import { useRef, useState, type FormEvent } from 'react'
import { Calculator, Info, Plus, Check } from 'lucide-react'
import { Button } from '../ui/button'
import {
  calculateTotals,
  commerceMoney,
  commerceRequest,
  billingLabels,
  useCommerce,
  type CatalogProduct,
  type CommerceProps,
  type Order,
} from '@/lib/commerce'
import { CommerceError, CommerceLoading, OrderTotals } from './shared'
import './commerce.css'
import { PaymentChoices, PaymentSummary } from './PaymentPlan'
import type { PaymentMonths } from '@/lib/installments'

export function ServiceCalculator({
  projectId,
  demo,
  leads,
  initialLeadId = '',
  onSaved,
  onManage,
}: Pick<CommerceProps, 'projectId' | 'demo' | 'leads'> & {
  initialLeadId?: string
  onSaved: (order: Order) => void
  onManage?: () => void
}) {
  const [revision, setRevision] = useState(0)
  const catalog = useCommerce<CatalogProduct[]>(projectId, demo, '/catalog', revision)
  const [customer, setCustomer] = useState(initialLeadId)
  const [quantities, setQuantities] = useState<Record<string, number>>({})
  const [query, setQuery] = useState('')
  const [note, setNote] = useState('')
  const [paymentMonths, setPaymentMonths] = useState<PaymentMonths>(1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const key = useRef(crypto.randomUUID())
  const lock = useRef(false)
  const products = (catalog.data || []).filter((p) => p.active)
  const selected = products.filter((p) => quantities[p.id] > 0)
  const mixed = new Set(selected.map((p) => p.price_includes_vat)).size > 1
  const totals = calculateTotals(
    selected.map((p) => ({
      billing_interval: p.billing_interval,
      line_total_ore: p.price_ore * quantities[p.id],
    })),
  )
  function changeQuantity(id: string, quantity: number) {
    setQuantities((q) => ({ ...q, [id]: quantity }))
    setPaymentMonths(1)
    key.current = crypto.randomUUID()
  }
  async function save(event: FormEvent) {
    event.preventDefault()
    if (lock.current || !customer || !selected.length || mixed) return
    if (
      selected.some(
        (p) =>
          !Number.isInteger(quantities[p.id]) || quantities[p.id] < 1 || quantities[p.id] > 100,
      )
    ) {
      setError('Antall må være et helt tall fra 1 til 100.')
      return
    }
    lock.current = true
    setBusy(true)
    setError('')
    try {
      const order = await commerceRequest<Order>(
        projectId,
        demo,
        '/orders',
        {
          method: 'POST',
          body: JSON.stringify({
            lead_id: customer,
            idempotency_key: key.current,
            items: selected.map((p) => ({ product_id: p.id, quantity: quantities[p.id] })),
            note,
            due_at: null,
            payment_months: totals.one_time > 0 ? paymentMonths : 1,
          }),
        },
        leads,
      )
      onSaved(order)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kunne ikke lagre utkastet.')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  if (catalog.error)
    return <CommerceError message={catalog.error} retry={() => setRevision((v) => v + 1)} />
  if (!catalog.data) return <CommerceLoading />
  return (
    <form className="service-calculator commerce-form" onSubmit={save}>
      <div className="calculator-intro">
        <Calculator />
        <div>
          <h2>Intern priskalkulator</h2>
          <p>
            Velg tjenester sammen med kunden. Beregningen sendes ikke og bekrefter ingen avtale.
          </p>
        </div>
      </div>
      <label>
        Kunde
        <select
          aria-label="Kunde"
          required
          value={customer}
          disabled={busy}
          onChange={(e) => {
            setCustomer(e.target.value)
            key.current = crypto.randomUUID()
          }}
        >
          <option value="">Velg kunde …</option>
          {leads.map((l) => (
            <option key={l.id} value={l.id}>
              {l.company}
            </option>
          ))}
        </select>
      </label>
      {!products.length ? (
        <div className="commerce-alert-note">
          <p>
            Ingen tjenester er lagt inn ennå. Lederen må legge til tjenester og priser før dere kan
            beregne en bestilling.
          </p>
          {onManage && (
            <Button type="button" variant="outline" onClick={onManage}>
              Legg inn tjenester og priser
            </Button>
          )}
        </div>
      ) : (
        <>
          <label>
            Finn tjeneste
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Nettside, drift, resepsjonist …"
            />
          </label>
          <div className="calculator-services">
            {products
              .filter((p) => `${p.name} ${p.category}`.toLowerCase().includes(query.toLowerCase()))
              .map((p) => (
                <article
                  key={p.id}
                  className={`calculator-service ${quantities[p.id] ? 'chosen' : ''}`}
                >
                  <button
                    type="button"
                    className="calculator-choice"
                    aria-pressed={!!quantities[p.id]}
                    disabled={busy}
                    onClick={() => changeQuantity(p.id, quantities[p.id] ? 0 : 1)}
                  >
                    {quantities[p.id] ? <Check /> : <Plus />}
                    <span>
                      <strong>{p.name}</strong>
                      <small>
                        {commerceMoney(p.price_ore)} · {billingLabels[p.billing_interval]} ·{' '}
                        {p.price_includes_vat ? 'inkl.' : 'ekskl.'} mva.
                      </small>
                    </span>
                  </button>
                  <details className="calculator-info">
                    <summary aria-label={`Om ${p.name}`}>
                      <Info size={16} /> Hva er dette?
                    </summary>
                    <p>{p.description || 'Lederen har ikke lagt inn en forklaring ennå.'}</p>
                  </details>
                  {!!quantities[p.id] && (
                    <label>
                      Antall
                      <input
                        aria-label={`Antall ${p.name}`}
                        type="number"
                        min="1"
                        max="100"
                        step="1"
                        required
                        disabled={busy}
                        value={quantities[p.id]}
                        onChange={(e) => changeQuantity(p.id, Number(e.target.value))}
                      />
                    </label>
                  )}
                </article>
              ))}
          </div>
          <section className="calculator-estimate" aria-label="Prisoverslag">
            <h3>Prisoverslag</h3>
            {!selected.length ? (
              <p>Velg minst én tjeneste.</p>
            ) : mixed ? (
              <p role="alert">
                Prisene blander inkl. og ekskl. mva. Velg tjenester med samme avgiftsgrunnlag.
              </p>
            ) : (
              <>
                <OrderTotals totals={totals} />
                <PaymentChoices
                  principal={totals.one_time}
                  value={paymentMonths}
                  disabled={busy}
                  onChange={(value) => {
                    setPaymentMonths(value)
                    key.current = crypto.randomUUID()
                  }}
                />
                <PaymentSummary
                  principal={totals.one_time}
                  months={paymentMonths}
                  monthly={totals.monthly}
                />
                <p>
                  {selected[0].price_includes_vat
                    ? 'Alle beløp inkluderer mva.'
                    : 'Alle beløp er ekskl. mva.'}{' '}
                  Engangspris og abonnement vises hver for seg.
                </p>
              </>
            )}
          </section>
          <label>
            Behov og avklaringer
            <textarea
              maxLength={4000}
              value={note}
              disabled={busy}
              onChange={(e) => {
                setNote(e.target.value)
                key.current = crypto.randomUUID()
              }}
              placeholder="Hva ønsker kunden, og hva gjenstår å avklare?"
            />
          </label>
          {error && <CommerceError message={error} />}
          <Button disabled={busy || !customer || !selected.length || mixed}>
            {busy ? 'Lagrer …' : 'Lagre bestillingsutkast'}
          </Button>
          <p className="commerce-note">
            Prisene styres av lederen. Utkastet er ikke en bekreftet bestilling. Ved lagring brukes
            gjeldende katalogpriser; kontroller det lagrede utkastet.
          </p>
        </>
      )}
    </form>
  )
}
