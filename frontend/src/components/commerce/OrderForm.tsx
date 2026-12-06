// Den eksisterende katalogbaserte ordreflyten.
// Nettsideavtaler opprettes gjennom AgreementForm; denne beholdes for kompatibilitet.

import { useState, type FormEvent } from 'react'
import { osloInputToIso } from '@/components/activity/dates'
import { Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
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
import { CommerceError, CommerceLoading, OrderTotals, localDateInput } from './shared'
import { discountSavings, validDiscount } from '@/lib/discounts'
import { DiscountPicker } from './DiscountPicker'

export function OrderForm({
  projectId,
  demo,
  leads,
  order,
  onSaved,
}: Pick<CommerceProps, 'projectId' | 'demo' | 'leads'> & {
  order?: Order
  onSaved: (order: Order) => void
}) {
  const [revision, setRevision] = useState(0)
  const catalog = useCommerce<CatalogProduct[]>(projectId, demo, '/catalog', revision)
  const [lines, setLines] = useState(
    order?.items
      .filter((item) => item.component !== 'maintenance')
      .map((item) => ({
        product_id: item.product_id || '',
        quantity: item.quantity,
        discount_percent: item.discount_percent || 0,
        discount_reason: item.discount_reason || '',
      })) || [{ product_id: '', quantity: 1, discount_percent: 0, discount_reason: '' }],
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [idempotencyKey] = useState(() => crypto.randomUUID())
  const products = (catalog.data || []).filter((product) => product.active)
  const packageOrder = !!order?.items.some((item) => item.component === 'website')
  const hasPackage = lines.some((line) =>
    products.some((p) => p.id === line.product_id && p.is_package),
  )
  const mixedTaxBasis =
    new Set(
      lines.flatMap((line) => {
        const product = products.find((p) => p.id === line.product_id)
        return product ? [product.price_includes_vat] : []
      }),
    ).size > 1
  const totals = calculateTotals(
    lines.flatMap((line) => {
      const product = products.find((p) => p.id === line.product_id)
      return product
        ? [
            {
              billing_interval: product.billing_interval,
              line_total_ore:
                (product.price_ore -
                  discountSavings(
                    product.price_ore,
                    validDiscount(line.discount_percent) ? line.discount_percent : 0,
                  )) *
                line.quantity,
            },
            ...(product.is_package && product.maintenance_price_ore
              ? [
                  {
                    billing_interval: 'monthly' as const,
                    line_total_ore: product.maintenance_price_ore,
                  },
                ]
              : []),
          ]
        : []
    }),
  )
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    if (lines.some((line) => !validDiscount(line.discount_percent))) {
      setError('Velg ingen rabatt eller en hel prosent fra 5 til 99.')
      return
    }
    if (mixedTaxBasis) {
      setError(
        'Velg produkter med samme avgiftsgrunnlag. Pris inkl. og ekskl. mva. kan ikke kombineres i én ordre.',
      )
      return
    }
    if (
      lines.some(
        (line) =>
          !line.product_id ||
          line.quantity < 1 ||
          line.quantity > 100 ||
          !Number.isInteger(line.quantity),
      )
    ) {
      setError('Velg produkt og et helt antall mellom 1 og 100 på hver linje.')
      return
    }
    const data = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      const saved = await commerceRequest<Order>(
        projectId,
        demo,
        `/orders${order ? '/' + order.id : ''}`,
        {
          method: order ? 'PATCH' : 'POST',
          body: JSON.stringify({
            ...(order
              ? { version: order.version }
              : { lead_id: data.get('lead'), idempotency_key: idempotencyKey }),
            items: lines,
            note: String(data.get('note')).trim(),
            due_at: data.get('due') ? osloInputToIso(String(data.get('due'))) : null,
          }),
        },
        leads,
      )
      onSaved(saved)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kunne ikke lagre ordren.')
    } finally {
      setBusy(false)
    }
  }
  if (catalog.error)
    return <CommerceError message={catalog.error} retry={() => setRevision((v) => v + 1)} />
  if (!catalog.data) return <CommerceLoading />
  if (!products.length)
    return (
      <div className="commerce-alert-note">
        Prosjektet har ingen aktive produkter. En administrator kan legge dem til under Produkter.
      </div>
    )
  return (
    <form className="commerce-form crm-commerce-form crm-order-form" onSubmit={save}>
      {order ? (
        <div className="commerce-alert-note">
          Kunde: {order.customer.company}. Når du lagrer utkastet, beregnes linjene med prisene i
          dagens produktkatalog. Bekreftede ordre beholder alltid sitt prisgrunnlag.
        </div>
      ) : (
        <label>
          Kunde
          <select name="lead" aria-label="Kunde" required autoFocus defaultValue="">
            <option value="" disabled>
              Velg kunde …
            </option>
            {leads.map((lead) => (
              <option key={lead.id} value={lead.id}>
                {lead.company}
                {lead.contact ? ` · ${lead.contact}` : ''}
              </option>
            ))}
          </select>
          <small>Kunden må ligge i dette prosjektets kundeliste.</small>
        </label>
      )}
      <div className="commerce-line-items">
        {lines.map((line, index) => (
          <div className="commerce-line" key={index}>
            <label>
              Produkt {index + 1}
              <select
                aria-label={`Produkt ${index + 1}`}
                required
                value={line.product_id}
                onChange={(e) => {
                  const chosen = products.find((p) => p.id === e.target.value)
                  setLines((items) =>
                    chosen?.is_package
                      ? [{ ...line, product_id: chosen.id, quantity: 1 }]
                      : items.map((item, i) =>
                          i === index
                            ? {
                                ...item,
                                product_id: e.target.value,
                                discount_percent: 0,
                                discount_reason: '',
                              }
                            : item,
                        ),
                  )
                }}
              >
                <option value="" disabled>
                  Velg produkt …
                </option>
                {products
                  .filter(
                    (product) =>
                      !packageOrder ||
                      (product.is_package &&
                        (product.payment_terms || [1, 6, 12, 24]).includes(
                          order?.payment_months || 1,
                        )),
                  )
                  .map((product) => (
                    <option key={product.id} value={product.id}>
                      {product.name} · {commerceMoney(product.price_ore)} /{' '}
                      {billingLabels[product.billing_interval].toLowerCase()}
                    </option>
                  ))}
              </select>
            </label>
            {!hasPackage && (
              <label>
                Antall
                <input
                  aria-label={`Antall ${index + 1}`}
                  type="number"
                  min="1"
                  max="100"
                  step="1"
                  required
                  value={line.quantity}
                  onChange={(e) =>
                    setLines((items) =>
                      items.map((item, i) =>
                        i === index ? { ...item, quantity: Number(e.target.value) } : item,
                      ),
                    )
                  }
                />
              </label>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Fjern produkt ${index + 1}`}
              disabled={lines.length === 1}
              onClick={() => setLines((items) => items.filter((_, i) => i !== index))}
            >
              <Trash2 />
            </Button>
          </div>
        ))}
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={hasPackage || lines.length >= 50}
        onClick={() =>
          setLines((items) => [
            ...items,
            { product_id: '', quantity: 1, discount_percent: 0, discount_reason: '' },
          ])
        }
      >
        <Plus />
        Legg til produkt
      </Button>
      {mixedTaxBasis ? (
        <div className="commerce-alert-note">
          Ordren kombinerer priser inkl. og ekskl. mva. Velg produkter med samme avgiftsgrunnlag før
          du lagrer.
        </div>
      ) : (
        <OrderTotals totals={totals} />
      )}
      {hasPackage &&
        lines.map((line, index) => {
          const product = products.find((p) => p.id === line.product_id && p.is_package)
          return (
            product && (
              <DiscountPicker
                key={line.product_id}
                price={product.price_ore}
                percent={line.discount_percent}
                reason={line.discount_reason}
                disabled={busy}
                onChange={(percent, reason) =>
                  setLines((items) =>
                    items.map((item, i) =>
                      i === index
                        ? { ...item, discount_percent: percent, discount_reason: reason }
                        : item,
                    ),
                  )
                }
              />
            )
          )
        })}
      <p className="commerce-note">
        Beløp følger avgiftsgrunnlaget på hvert produkt. Måneds- og årsbeløp er løpende kostnader.
      </p>
      <label>
        Oppfølgingstidspunkt
        <input
          name="due"
          type="datetime-local"
          defaultValue={localDateInput(order?.due_at || null)}
        />
        <small>Tidssonen følger enheten din. Kalenderen viser avtalen i norsk tid.</small>
      </label>
      <label>
        Internt notat
        <textarea
          name="note"
          maxLength={4000}
          defaultValue={order?.note}
          placeholder="Behov, avklaringer og neste steg …"
        />
      </label>
      {error && <CommerceError message={error} />}
      <div className="commerce-form-actions">
        <small className="commerce-muted">
          {demo ? 'Lagres bare i demonstrasjonen.' : 'Ordren lagres som utkast.'}
        </small>
        <Button disabled={busy}>
          {busy ? 'Lagrer …' : order ? 'Lagre utkast' : 'Opprett utkast'}
        </Button>
      </div>
    </form>
  )
}
