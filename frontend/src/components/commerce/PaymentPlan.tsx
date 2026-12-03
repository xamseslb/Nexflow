import { commerceMoney } from '@/lib/commerce'
import { installmentPlan, paymentTerms, type PaymentMonths } from '@/lib/installments'

export function PaymentChoices({
  principal,
  value,
  disabled,
  onChange,
}: {
  principal: number
  value: PaymentMonths
  disabled: boolean
  onChange: (value: PaymentMonths) => void
}) {
  if (principal <= 0)
    return (
      <p className="commerce-note">Delbetaling gjelder engangsbeløp. Abonnement betales løpende.</p>
    )
  return (
    <fieldset className="payment-choices">
      <legend>Velg betaling av engangsbeløpet</legend>
      <p>Samme totalpris ved alle valg. Ingen renter eller gebyrer.</p>
      <div className="payment-options">
        {paymentTerms.map((months) => {
          const plan = installmentPlan(principal, months)
          return (
            <label key={months} className={value === months ? 'selected' : ''}>
              <input
                type="radio"
                name="payment-plan"
                value={months}
                checked={value === months}
                disabled={disabled || (months > 1 && principal < months)}
                onChange={() => onChange(months)}
              />
              <strong>{months === 1 ? 'Alt med én gang' : `${months} måneder`}</strong>
              <span>
                {commerceMoney(plan.regular)}
                {months > 1 ? ' / mnd.' : ''}
              </span>
              {months > 1 && plan.last !== plan.regular && (
                <small>Siste avdrag: {commerceMoney(plan.last)}</small>
              )}
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

export function PaymentSummary({
  principal,
  months,
  monthly = 0,
}: {
  principal: number
  months: number
  monthly?: number
}) {
  if (principal <= 0) return null
  const plan = installmentPlan(principal, months)
  return (
    <section className="payment-summary" aria-label="Betalingsplan">
      <h4>{months === 1 ? 'Engangsbetaling' : `Delbetaling over ${months} måneder`}</h4>
      <p>
        Totalpris for engangstjenestene: <strong>{commerceMoney(principal)}</strong>
      </p>
      {months > 1 && (
        <>
          <p>
            {months - 1} avdrag à <strong>{commerceMoney(plan.regular)}</strong> og siste avdrag{' '}
            <strong>{commerceMoney(plan.last)}</strong>.
          </p>
          <p>Renter og gebyrer: 0 kr. Totalprisen endres ikke.</p>
          {monthly > 0 && (
            <p>
              Med månedlig abonnement:{' '}
              <strong>{commerceMoney(plan.regular + monthly)} / mnd.</strong> de første {months - 1}{' '}
              månedene og <strong>{commerceMoney(plan.last + monthly)}</strong> siste avdragsmåned.
              Deretter <strong>{commerceMoney(monthly)} / mnd.</strong> for abonnementet så lenge
              det løper.
            </p>
          )}
        </>
      )}
      <small>
        Eventuelle årsabonnement vises separat. Dette er en betalingsplan i utkastet, ikke
        automatisk fakturering.
      </small>
    </section>
  )
}
