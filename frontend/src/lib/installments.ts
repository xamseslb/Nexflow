export const paymentTerms = [1, 6, 12, 24] as const
export type PaymentMonths = (typeof paymentTerms)[number]

// Integer øre keep the exact catalog total. The last payment absorbs rounding,
// so neither interest nor an accidental extra charge is introduced.
export function installmentPlan(principal: number, months: number) {
  if (
    !Number.isSafeInteger(principal) ||
    principal < 0 ||
    !paymentTerms.includes(months as PaymentMonths)
  )
    throw new Error('Ugyldig betalingsplan')
  const regular = Math.floor(principal / months)
  return { principal, months, regular, last: principal - regular * (months - 1) }
}
