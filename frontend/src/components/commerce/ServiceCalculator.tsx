// Intern kalkulator. Bare eksplisitt lagring oppretter et utkast; API-et fastsetter prisene.
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Package, Info, Plus, Check, ChevronRight, FileText } from 'lucide-react'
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
import './package-builder.css'
import { PaymentChoices } from './PaymentPlan'
import { PackagePriceSummary } from './PackagePriceSummary'
import { installmentPlan, type PaymentMonths } from '@/lib/installments'
import { discountSavings, validDiscount } from '@/lib/discounts'
import { DiscountPicker } from './DiscountPicker'
import { NeedsAnalysis, needsSummary, type NeedsAnswers } from './NeedsAnalysis'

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
  const [needs, setNeeds] = useState<NeedsAnswers>({})
  const [paymentMonths, setPaymentMonths] = useState<PaymentMonths>(1)
  const [discount, setDiscount] = useState(0)
  const [discountReason, setDiscountReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const key = useRef(crypto.randomUUID())
  const lock = useRef(false)
  const summaryRef = useRef<HTMLElement>(null)
  const [summaryInView, setSummaryInView] = useState(false)
  useEffect(() => {
    if (!summaryRef.current) return
    // The mobile shortcut disappears at its destination, leaving the save button unobstructed.
    const observer = new IntersectionObserver(([entry]) => setSummaryInView(entry.isIntersecting), {
      threshold: 0.1,
      rootMargin: '0px 0px -100px 0px',
    })
    observer.observe(summaryRef.current)
    return () => observer.disconnect()
  }, [catalog.data])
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
  const visibleProducts = products.filter((p) =>
    `${p.name} ${p.category}`.toLowerCase().includes(query.toLowerCase()),
  )
  const mobilePrice = selected && validPrice ? principal : 0
  const currentPayment =
    installmentPlan(mobilePrice, paymentMonths).regular +
    (paymentMonths > 1 ? selected?.maintenance_price_ore || 0 : 0)
  function showSummary() {
    summaryRef.current?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'start',
    })
    summaryRef.current?.focus({ preventScroll: true })
  }
  function selectPackage(id: string) {
    setSelectedId(id)
    setPaymentMonths(1)
    key.current = crypto.randomUUID()
  }
  async function save(event: FormEvent) {
    event.preventDefault()
    if (lock.current || !customer || !selected || !validPrice) return
    const savedNote = [needsSummary(needs), note.trim()].filter(Boolean).join('\n\n')
    if (savedNote.length > 4000) {
      setError('Behovsanalysen og notatet kan til sammen være maks 4000 tegn. Forkort notatet.')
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
            items: [
              {
                product_id: selected.id,
                quantity: 1,
                discount_percent: discount,
                discount_reason: discount ? discountReason : '',
              },
            ],
            note: savedNote,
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
    <form className="service-calculator commerce-form package-builder" onSubmit={save}>
      <div className="calculator-intro">
        <div className="builder-intro-icon">
          <Package size={23} />
        </div>
        <div>
          <h2>Sett sammen bestillingen</h2>
          <p>Velg pakke og betaling. Prisen regnes ut for deg.</p>
        </div>
        <span className="builder-draft-label">Bestillingsutkast</span>
      </div>
      <div className="package-builder-grid">
        <div className="package-builder-fields">
          <section className="builder-panel">
            <div className="builder-section-heading">
              <span className="builder-step">01</span>
              <h3>Kunde og nettsidepakke</h3>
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
                  setNeeds({})
                  setNote('')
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
            <NeedsAnalysis
              value={needs}
              onChange={(value) => {
                setNeeds(value)
                key.current = crypto.randomUUID()
              }}
            />
            {!products.length ? (
              <div className="commerce-alert-note">
                <p>
                  Ingen nettsidepakker er lagt inn ennå. Lederen kan opprette en pakke under
                  Tjenester og priser.
                </p>
                {onManage && (
                  <Button type="button" variant="outline" onClick={onManage}>
                    Legg inn tjenester og priser
                  </Button>
                )}
              </div>
            ) : (
              <>
                <label className="builder-search">
                  <span>Finn pakke</span>
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Søk etter nettsidepakke …"
                  />
                </label>
                <div className="calculator-services">
                  {visibleProducts.map((p) => (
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
                        <span className="package-choice-indicator">
                          {selectedId === p.id ? <Check size={17} /> : <Plus size={17} />}
                        </span>
                        <span className="package-choice-name">
                          <strong>{p.name}</strong>
                          <small>
                            + {commerceMoney(p.maintenance_price_ore || 0)} / mnd. vedlikehold
                          </small>
                        </span>
                        <span className="package-choice-price">
                          <strong>{commerceMoney(p.price_ore)}</strong>
                          <small>{p.price_includes_vat ? 'inkl.' : 'ekskl.'} mva.</small>
                        </span>
                      </button>
                      <details className="calculator-info">
                        <summary aria-label={`Om ${p.name}`}>
                          <Info size={14} /> Hva er inkludert?
                        </summary>
                        <p>{p.description || 'Lederen har ikke lagt inn en forklaring ennå.'}</p>
                      </details>
                    </article>
                  ))}
                  {!visibleProducts.length && (
                    <p className="builder-empty-search" role="status">
                      Ingen pakker matcher søket.{' '}
                      <button type="button" onClick={() => setQuery('')}>
                        Vis alle pakker
                      </button>
                    </p>
                  )}
                </div>
              </>
            )}
          </section>
          {selected && (
            <section className="builder-panel builder-payment-panel">
              <div className="builder-section-heading">
                <span className="builder-step">02</span>
                <h3>Rabatt og betaling</h3>
              </div>
              <DiscountPicker
                compact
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
                compact
                principal={principal}
                monthly={selected.maintenance_price_ore || 0}
                terms={selected.payment_terms}
                value={paymentMonths}
                disabled={busy || !validDiscount(discount)}
                onChange={(value) => {
                  setPaymentMonths(value)
                  key.current = crypto.randomUUID()
                }}
              />
            </section>
          )}
          <details className="builder-notes builder-panel">
            <summary>
              <FileText size={17} />
              <span>
                Behov og avklaringer <small>Valgfritt</small>
              </span>
              <Plus size={16} />
            </summary>
            <label>
              Behov og avklaringer
              <textarea
                rows={3}
                maxLength={4000}
                value={note}
                disabled={busy}
                onChange={(e) => {
                  setNote(e.target.value)
                  key.current = crypto.randomUUID()
                }}
                placeholder="Hva er avtalt, og hva bør vi vite?"
              />
            </label>
          </details>
        </div>
        <section className="builder-summary" aria-label="Pakkepris" ref={summaryRef} tabIndex={-1}>
          {selected ? (
            <PackagePriceSummary
              product={selected}
              principal={principal}
              months={paymentMonths}
              discount={discount}
              valid={validPrice}
            />
          ) : (
            <div className="price-summary-placeholder">
              <Package size={30} />
              <h3>Din bestilling</h3>
              <p>Velg en nettsidepakke for å se pris og betalingsvalg her.</p>
              <span>Nettside · Vedlikehold · Rabatt</span>
            </div>
          )}
          {error && <CommerceError message={error} />}
          <div className="builder-save">
            <Button disabled={busy || !customer || !selected || !validPrice}>
              {busy ? 'Lagrer …' : 'Lagre bestillingsutkast'}
              <ChevronRight size={17} />
            </Button>
            <p>
              {!customer
                ? 'Velg en kunde før du lagrer.'
                : 'Lagres som utkast. Ingen betaling eller bekreftet avtale.'}
            </p>
            {selected && <small>Pris og rabatt kontrolleres mot katalogen ved lagring.</small>}
          </div>
        </section>
      </div>
      {selected && !summaryInView && (
        <div className="builder-mobile-total" aria-label="Prisoversikt">
          <div>
            <small>
              {paymentMonths === 1
                ? 'Nettside · engangspris'
                : `Inkl. vedlikehold · ${paymentMonths} mnd.`}
            </small>
            <strong>
              {validPrice ? commerceMoney(currentPayment) : 'Kontroller rabatt'}
              {validPrice && paymentMonths > 1 && <span> / mnd.</span>}
            </strong>
          </div>
          <button type="button" onClick={showSummary}>
            Se oversikt <ChevronRight size={16} />
          </button>
        </div>
      )}
    </form>
  )
}
