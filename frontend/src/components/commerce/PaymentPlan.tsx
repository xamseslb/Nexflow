import { commerceMoney } from '@/lib/commerce'
import { installmentPlan, paymentTerms, type PaymentMonths } from '@/lib/installments'

export function PaymentChoices({
  principal,
  monthly = 0,
  terms = paymentTerms,
  value,
  disabled,
  compact = false,
  onChange,
}: {
  principal: number
  monthly?: number
  terms?: readonly number[]
  value: PaymentMonths
  disabled: boolean
  compact?: boolean
  onChange: (value: PaymentMonths) => void
}) {
  if (principal <= 0)
    return (
      <p className="commerce-note">Delbetaling gjelder engangsbeløp. Abonnement betales løpende.</p>
    )
  return (
    <fieldset className={`payment-choices ${compact ? 'payment-compact' : ''}`}>
      <legend>Velg betalingsmåte</legend>
      <p>
        {compact
          ? 'Ingen renter eller gebyrer. Månedspris inkluderer vedlikehold.'
          : 'Samme kjøpesum ved alle valg. Ingen renter eller gebyrer. Vedlikehold betales månedlig.'}
      </p>
      <div className="payment-options">
        {paymentTerms
          .filter((term) => terms.includes(term))
          .map((months) => {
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
                  {commerceMoney(plan.regular + (months > 1 ? monthly : 0))}
                  {months > 1 ? ' / mnd.' : ''}
                </span>
                {monthly > 0 && (!compact || months === 1) && (
                  <small>
                    {months === 1
                      ? `+ ${commerceMoney(monthly)} / mnd. vedlikehold`
                      : `${commerceMoney(plan.regular)} nettside + ${commerceMoney(monthly)} vedlikehold`}
                  </small>
                )}
                {months > 1 && plan.last !== plan.regular && (
                  <small>Siste måned: {commerceMoney(plan.last + monthly)}</small>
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
  packagePlan = false,
}: {
  principal: number
  months: number
  monthly?: number
  packagePlan?: boolean
}) {
  if (principal <= 0) return null
  const plan = installmentPlan(principal, months)
  return (
    <section className="payment-summary" aria-label="Betalingsplan">
      <h4>{months === 1 ? 'Engangsbetaling' : `Delbetaling over ${months} måneder`}</h4>
      <p>
        {packagePlan ? 'Nettsidens totalpris:' : 'Totalpris for engangstjenestene:'}{' '}
        <strong>{commerceMoney(principal)}</strong>
      </p>
      {months === 1 && monthly > 0 && (
        <p>
          Fast {packagePlan ? 'vedlikehold' : 'abonnement'}:{' '}
          <strong>{commerceMoney(monthly)} / mnd.</strong> så lenge det løper.
        </p>
      )}
      {months > 1 && (
        <>
          <p>
            {months - 1} avdrag à <strong>{commerceMoney(plan.regular)}</strong> og siste avdrag{' '}
            <strong>{commerceMoney(plan.last)}</strong>.
          </p>
          <p>Renter og gebyrer: 0 kr. Totalprisen endres ikke.</p>
          {monthly > 0 && (
            <p>
              Med {packagePlan ? 'vedlikehold' : 'månedlig abonnement'}:{' '}
              <strong>{commerceMoney(plan.regular + monthly)} / mnd.</strong> de første {months - 1}{' '}
              månedene og <strong>{commerceMoney(plan.last + monthly)}</strong> siste avdragsmåned.
              Deretter <strong>{commerceMoney(monthly)} / mnd.</strong> for{' '}
              {packagePlan ? 'vedlikeholdet' : 'abonnementet'} så lenge det løper.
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
