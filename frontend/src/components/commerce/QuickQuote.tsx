import { commerceMoney as money } from '@/lib/commerce'
import { installmentPlan, paymentTerms } from '@/lib/installments'
import { validDiscount, discountSavings } from '@/lib/discounts'
import { ArrowRight, BadgePercent } from 'lucide-react'
import type { CallQuote } from './useCallQuote'
import { Button } from '../ui/button'

export function QuickQuote({
  quote: q,
  review,
  disabled,
}: {
  quote: CallQuote
  review: () => void
  disabled: boolean
}) {
  const { catalog, packages, product, principal, priceOk, months, discount, chosen } = q
  const suggestion = packages[0]?.matches.length ? packages[0] : undefined
  const maintenance = product?.maintenance_price_ore || 0
  const plan = priceOk ? installmentPlan(principal, months) : undefined
  const unmatched = q.answers.filter((label) => !chosen?.matches.includes(label))
  return (
    <section className="rd-quote" aria-label="Hurtigpris">
      {catalog.error ? (
        <p role="alert">
          {catalog.error}{' '}
          <button className="rd-link" type="button" onClick={() => q.setRevision((n) => n + 1)}>
            Hent på nytt
          </button>
        </p>
      ) : !catalog.data ? (
        <p role="status">Henter pakker …</p>
      ) : !packages.length ? (
        <p>Ingen aktive nettsidepakker. En leder kan legge dem inn i Tjenester og priser.</p>
      ) : (
        <>
          {suggestion && suggestion.product.id !== q.selected ? (
            <div className="rd-recommend">
              <span>Mulig treff · {suggestion.matches.join(' · ')}</span>
              <button
                type="button"
                className="rd-link"
                onClick={() => q.choose(suggestion.product.id)}
                disabled={disabled}
              >
                Velg {suggestion.product.name} <ArrowRight size={15} />
              </button>
            </div>
          ) : (
            !product && (
              <p>
                {q.answers.length
                  ? 'Ingen tydelige treff. Sjekk innholdet før du foreslår en pakke.'
                  : 'Velg kundens behov for å se hvilke pakker som passer.'}
              </p>
            )
          )}
          <label>
            Nettsidepakke
            <select
              disabled={disabled}
              value={q.selected}
              onChange={(e) => q.choose(e.target.value)}
            >
              <option value="">Velg pakke …</option>
              {packages.map(({ product: p }) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {money(p.price_ore)}
                </option>
              ))}
            </select>
          </label>
          {product && (
            <>
              <details>
                <summary>Hva er inkludert?</summary>
                <p>{product.description || 'Sjekk innholdet med leder.'}</p>
              </details>
              {unmatched.length > 0 && (
                <p className="rd-warning">
                  Avklar om pakken dekker {unmatched.join(', ').toLocaleLowerCase('nb-NO')}.
                </p>
              )}
              <div className="rd-split">
                <label>
                  Betaling
                  <select
                    value={months}
                    disabled={disabled}
                    onChange={(e) => {
                      const term = paymentTerms.find((n) => n === Number(e.target.value))
                      if (term) q.setMonths(term)
                    }}
                  >
                    {paymentTerms
                      .filter((n) => product.payment_terms?.includes(n) ?? true)
                      .map((n) => (
                        <option key={n} value={n}>
                          {n === 1 ? 'Engangsbeløp' : n + ' måneder'}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Rabatt (%)
                  <input
                    type="number"
                    min={0}
                    max={99}
                    step={1}
                    value={Number.isNaN(discount) ? '' : discount}
                    disabled={disabled}
                    onChange={(e) => {
                      const value = e.currentTarget.valueAsNumber
                      q.setDiscount(value)
                      if (value === 0) q.setReason('')
                    }}
                  />
                </label>
              </div>
              {discount > 0 && (
                <details className="rd-reason">
                  <summary>Rabattgrunn (valgfritt)</summary>
                  <label>
                    Kampanje eller årsak
                    <input
                      disabled={disabled}
                      maxLength={300}
                      value={q.reason}
                      onChange={(e) => q.setReason(e.target.value)}
                    />
                  </label>
                </details>
              )}
              {!validDiscount(discount) ? (
                <p role="alert">Velg 0 eller et helt tall fra 5 til 99 %.</p>
              ) : !plan ? (
                <p role="alert">Kontroller beløpet og betalingsmåten.</p>
              ) : (
                <div className="rd-total" aria-live="polite">
                  <span>
                    {months === 1 ? 'Engangsbeløp' : 'Per måned i ' + months + ' måneder'} ·{' '}
                    {product.price_includes_vat ? 'inkl.' : 'ekskl.'} mva.
                  </span>
                  <strong>{money(plan.regular + (months > 1 ? maintenance : 0))}</strong>
                  {months > 1 && <span>Nettside {money(principal)} totalt</span>}
                  {plan.last !== plan.regular && (
                    <span>Siste måned {money(plan.last + maintenance)}</span>
                  )}
                  <span>
                    {months === 1 ? '+ ' : 'Inkl. '}vedlikehold {money(maintenance)} / mnd.
                    {months > 1 && maintenance > 0 ? ' som fortsetter etter siste avdrag.' : ''}
                  </span>
                  {discount > 0 && (
                    <span className="rd-saving">
                      <BadgePercent size={15} />
                      Kunden sparer {money(discountSavings(product.price_ore, discount))}
                    </span>
                  )}
                </div>
              )}
              {!q.answers.length && <p>Velg minst ett behov før du går til avklaring.</p>}
              <Button
                type="button"
                disabled={disabled || !priceOk || !q.answers.length}
                onClick={review}
              >
                Avklar og se utkast <ArrowRight size={16} />
              </Button>
            </>
          )}
        </>
      )}
      {!!q.services.length && (
        <details>
          <summary>Andre aktuelle tjenester ({q.services.length})</summary>
          <p>Utenfor pakkeprisen. Avklar med spesialist.</p>
          {q.services.map((r) => (
            <p key={r.product.id}>
              {r.product.name} · {r.matches.join(', ')}
            </p>
          ))}
        </details>
      )}
    </section>
  )
}
