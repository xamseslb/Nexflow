// Match the API's integer-øre rounding; never discount monthly maintenance.
export function discountSavings(price: number, percent: number) {
  return Math.floor((price * percent + 50) / 100)
}

export function validDiscount(percent: number) {
  return Number.isInteger(percent) && (percent === 0 || (percent >= 5 && percent <= 99))
}
