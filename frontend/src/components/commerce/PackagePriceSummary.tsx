import { Check, ReceiptText, ArrowUpRight } from 'lucide-react'
import { commerceMoney, type CatalogProduct } from '@/lib/commerce'
import { installmentPlan, type PaymentMonths } from '@/lib/installments'

// Presentation only: both the payment choices and API still use integer øre.
export function PackagePriceSummary({
  product,
  principal,
  months,
  discount,
  valid,
}: {
  product: CatalogProduct
  principal: number
  months: PaymentMonths
  discount: number
  valid: boolean
}) {
  const plan = installmentPlan(principal, months)
  const maintenance = product.maintenance_price_ore || 0
  return (
    <section className="package-price-summary" aria-label="Betalingsplan" aria-live="polite">
      <div className="price-summary-caption">
        <ReceiptText size={17} />
        <span>Pris til kunden</span>
      </div>
      <h3>{product.name}</h3>
      {valid ? (
        <>
          <div className="price-summary-hero">
            <strong>{commerceMoney(months === 1 ? principal : plan.regular + maintenance)}</strong>
            <span>
              {months === 1 ? 'Engangsbetaling for nettsiden' : `per måned · ${months} måneder`}
            </span>
            <small>{product.price_includes_vat ? 'Inkl. mva.' : 'Ekskl. mva.'}</small>
          </div>
          {discount > 0 && (
            <div className="price-summary-savings">
              <Check size={15} />
              {discount} % rabatt · spar {commerceMoney(product.price_ore - principal)}
            </div>
          )}
          <dl className="price-summary-lines">
            <div>
              <dt>Nettside før rabatt</dt>
              <dd>{commerceMoney(product.price_ore)}</dd>
            </div>
            {discount > 0 && (
              <div>
                <dt>Rabatt ({discount} %)</dt>
                <dd>−{commerceMoney(product.price_ore - principal)}</dd>
              </div>
            )}
            <div className="price-summary-subtotal">
              <dt>Nettsidens totalpris</dt>
              <dd>{commerceMoney(principal)}</dd>
            </div>
            {months > 1 && (
              <div>
                <dt>Nettside / {months} måneder</dt>
                <dd>{commerceMoney(plan.regular)} / mnd.</dd>
              </div>
            )}
            <div>
              <dt>Fast vedlikehold</dt>
              <dd>{commerceMoney(maintenance)} / mnd.</dd>
            </div>
          </dl>
          <p className="price-summary-after">
            <ArrowUpRight size={16} />
            <span>
              {months === 1 ? (
                <>I tillegg {commerceMoney(maintenance)} / mnd. for vedlikehold.</>
              ) : (
                <>
                  Deretter <strong>{commerceMoney(maintenance)} / mnd.</strong> for vedlikehold.
                </>
              )}
            </span>
          </p>
          {months > 1 && (
            <details className="price-summary-details">
              <summary>Se betalingsplan</summary>
              <p>
                Delbetaling over {months} måneder. {months - 1} avdrag à{' '}
                {commerceMoney(plan.regular)} for nettsiden og siste avdrag{' '}
                {commerceMoney(plan.last)}.
              </p>
              <p>
                Med vedlikehold: {commerceMoney(plan.regular + maintenance)} / mnd. og{' '}
                {commerceMoney(plan.last + maintenance)} siste avdragsmåned. Renter og gebyrer: 0
                kr.
              </p>
            </details>
          )}
        </>
      ) : (
        <p className="price-summary-empty">
          Velg en gyldig rabatt og betalingsmåte for å se sluttprisen.
        </p>
      )}
    </section>
  )
}
