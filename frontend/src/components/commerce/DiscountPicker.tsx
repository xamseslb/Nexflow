import { commerceMoney } from '@/lib/commerce'
import { discountSavings, validDiscount } from '@/lib/discounts'

export function DiscountPicker({
  price,
  percent,
  reason,
  disabled,
  compact = false,
  onChange,
}: {
  price: number
  percent: number
  reason: string
  disabled: boolean
  compact?: boolean
  onChange: (percent: number, reason: string) => void
}) {
  const valid = validDiscount(percent)
  const savings = valid ? discountSavings(price, percent) : 0
  return (
    <section
      className={`package-discount ${compact ? 'discount-compact' : ''}`}
      aria-label="Rabatt på nettsiden"
    >
      <div>
        <h3>Rabatt på nettsiden</h3>
        <p>
          {compact
            ? 'Valgfritt. Gjelder nettsiden, ikke vedlikehold.'
            : 'Velg en rabatt. Alle betalingsmåter regnes om automatisk. Fast vedlikehold beholder prisen sin.'}
        </p>
      </div>
      <div className="discount-presets" role="group" aria-label="Hurtigvalg for rabatt">
        {[0, 5, 10, 15, 20].map((value) => (
          <button
            type="button"
            key={value}
            aria-pressed={percent === value}
            disabled={disabled}
            onClick={() => onChange(value, value ? reason : '')}
          >
            {value ? `${value} %` : 'Ingen rabatt'}
          </button>
        ))}
      </div>
      <div className="discount-fields">
        <label>
          Valgfri rabatt (%)
          <input
            type="number"
            min="0"
            max="99"
            step="1"
            required
            value={Number.isNaN(percent) ? '' : percent}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value === '' ? NaN : Number(e.target.value), reason)}
          />
          <small>Ingen rabatt (0), eller 5–99 %.</small>
        </label>
        {percent > 0 && (
          <label>
            Kampanje eller årsak (valgfritt)
            <input
              maxLength={300}
              value={reason}
              disabled={disabled}
              placeholder="F.eks. desemberkampanje"
              onChange={(e) => onChange(percent, e.target.value)}
            />
          </label>
        )}
      </div>
      {!valid ? (
        <p role="alert">Velg ingen rabatt eller en hel prosent fra 5 til 99.</p>
      ) : compact ? (
        percent > 0 && (
          <p className="discount-saving">
            Kunden sparer <strong>{commerceMoney(savings)}</strong> · Ny nettsidepris{' '}
            <strong>{commerceMoney(price - savings)}</strong>
          </p>
        )
      ) : (
        <dl className="discount-totals">
          <div>
            <dt>Nettside før rabatt</dt>
            <dd>{percent > 0 ? <s>{commerceMoney(price)}</s> : commerceMoney(price)}</dd>
          </div>
          <div>
            <dt>Kunden sparer{percent > 0 ? ` (${percent} %)` : ''}</dt>
            <dd>{commerceMoney(savings)}</dd>
          </div>
          <div>
            <dt>Nettside etter rabatt</dt>
            <dd>
              <strong>{commerceMoney(price - savings)}</strong>
            </dd>
          </div>
        </dl>
      )}
    </section>
  )
}
