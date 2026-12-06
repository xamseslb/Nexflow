// Intern kalkulator. Bare eksplisitt lagring oppretter et utkast; API-et fastsetter prisene.
import { useRef, useState, type FormEvent } from 'react'
import { Package, Info, Plus, Check } from 'lucide-react'
import { Button } from '../ui/button'
import {
  commerceMoney,
  commerceRequest,
  useCommerce,
  type CatalogProduct,
  type CommerceProps,
  type Order,
} from '@/lib/commerce'
import { CommerceError, CommerceLoading } from './shared'
import './commerce.css'
import { PaymentChoices, PaymentSummary } from './PaymentPlan'
import type { PaymentMonths } from '@/lib/installments'
import { discountSavings, validDiscount } from '@/lib/discounts'
import { DiscountPicker } from './DiscountPicker'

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
  const [selectedId, setSelectedId] = useState('')
  const [query, setQuery] = useState('')
  const [note, setNote] = useState('')
  const [paymentMonths, setPaymentMonths] = useState<PaymentMonths>(1)
  const [discount, setDiscount] = useState(0)
  const [discountReason, setDiscountReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const key = useRef(crypto.randomUUID())
  const lock = useRef(false)
  const products = (catalog.data || []).filter((p) => p.active && p.is_package)
  const selected = products.find((p) => p.id === selectedId)
  const validPrice =
    validDiscount(discount) &&
    !!selected &&
    selected.price_ore - discountSavings(selected.price_ore, discount) >= paymentMonths
  const principal = selected
    ? selected.price_ore -
      discountSavings(selected.price_ore, validDiscount(discount) ? discount : 0)
    : 0
  function selectPackage(id: string) {
    setSelectedId(id)
    setPaymentMonths(1)
    key.current = crypto.randomUUID()
  }
  async function save(event: FormEvent) {
    event.preventDefault()
    if (lock.current || !customer || !selected || !validPrice) return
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
            items: [
              {
                product_id: selected.id,
                quantity: 1,
                discount_percent: discount,
                discount_reason: discount ? discountReason : '',
              },
            ],
            note,
            due_at: null,
            payment_months: paymentMonths,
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
        <Package />
        <div>
          <h2>Velg nettsidepakke</h2>
          <p>
            Velg pakke og betalingsmåte. Nettside og fast vedlikehold vises samlet – ferdig regnet
            ut.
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
            Ingen nettsidepakker er lagt inn ennå. Lederen kan opprette en pakke under Tjenester og
            priser.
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
            Finn pakke
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Søk etter nettsidepakke …"
            />
          </label>
          <div className="calculator-services">
            {products
              .filter((p) => `${p.name} ${p.category}`.toLowerCase().includes(query.toLowerCase()))
              .map((p) => (
                <article
                  key={p.id}
                  className={`calculator-service ${selectedId === p.id ? 'chosen' : ''}`}
                >
                  <button
                    type="button"
                    className="calculator-choice"
                    aria-pressed={selectedId === p.id}
                    disabled={busy}
                    onClick={() => selectPackage(p.id)}
                  >
                    {selectedId === p.id ? <Check /> : <Plus />}
                    <span>
                      <strong>{p.name}</strong>
                      <small>
                        Nettside {commerceMoney(p.price_ore)} · vedlikehold{' '}
                        {commerceMoney(p.maintenance_price_ore || 0)} / mnd. ·{' '}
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
                </article>
              ))}
          </div>
          <section className="calculator-estimate" aria-label="Pakkepris">
            <h3>Pakkepris og betalingsmåte</h3>
            {!selected ? (
              <p>Velg en nettsidepakke.</p>
            ) : (
              <>
                <DiscountPicker
                  price={selected.price_ore}
                  percent={discount}
                  reason={discountReason}
                  disabled={busy}
                  onChange={(percent, reason) => {
                    setDiscount(percent)
                    setDiscountReason(reason)
                    key.current = crypto.randomUUID()
                  }}
                />
                <PaymentChoices
                  principal={principal}
                  monthly={selected.maintenance_price_ore || 0}
                  terms={selected.payment_terms}
                  value={paymentMonths}
                  disabled={busy}
                  onChange={(value) => {
                    setPaymentMonths(value)
                    key.current = crypto.randomUUID()
                  }}
                />
                <PaymentSummary
                  principal={principal}
                  months={paymentMonths}
                  monthly={selected.maintenance_price_ore || 0}
                  packagePlan
                />
                <p>
                  {selected.price_includes_vat
                    ? 'Alle beløp inkluderer mva.'
                    : 'Alle beløp er ekskl. mva.'}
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
          <Button disabled={busy || !customer || !selected || !validPrice}>
            {busy ? 'Lagrer …' : 'Lagre bestillingsutkast'}
          </Button>
          <p className="commerce-note">
            Grunnprisene styres av lederen. Rabatten gjelder denne bestillingen. Utkastet er ikke en
            bekreftet bestilling. Ved lagring brukes gjeldende katalogpriser og valgt rabatt;
            kontroller det lagrede utkastet.
          </p>
        </>
      )}
    </form>
  )
}
