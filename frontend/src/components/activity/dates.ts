// Kalenderperioder og konvertering mellom norske klokkeslett og ISO-tid.
// Europe/Oslo og sommertid håndteres eksplisitt; bruk disse hjelperne i datofeltene.

// Calendar arithmetic uses UTC date-only values; event labels always use Oslo time.
// This avoids a calendar changing day when opened on a device in another timezone.
export const osloDay = (value: Date = new Date()) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Oslo' }).format(value)

export const dateValue = (day: string) => new Date(`${day}T12:00:00Z`)
export const addDays = (day: string, count: number) => {
  const value = dateValue(day)
  value.setUTCDate(value.getUTCDate() + count)
  return value.toISOString().slice(0, 10)
}
export const monthStart = (day: string) => day.slice(0, 8) + '01'
export const monthEnd = (day: string) => {
  const value = dateValue(monthStart(day))
  value.setUTCMonth(value.getUTCMonth() + 1)
  value.setUTCDate(0)
  return value.toISOString().slice(0, 10)
}
export const weekStart = (day: string) => addDays(day, -((dateValue(day).getUTCDay() + 6) % 7))
export function shiftMonth(day: string, step: number) {
  const value = dateValue(monthStart(day))
  value.setUTCMonth(value.getUTCMonth() + step)
  return value.toISOString().slice(0, 10)
}
export function periodRange(day: string, period: 'day' | 'week' | 'month') {
  if (period === 'month') return { start: monthStart(day), end: monthEnd(day) }
  if (period === 'week') return { start: weekStart(day), end: addDays(weekStart(day), 6) }
  return { start: day, end: day }
}
export const dateLabel = (day: string, options: Intl.DateTimeFormatOptions = {}) =>
  new Intl.DateTimeFormat('nb-NO', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
    ...options,
  }).format(dateValue(day))
export const timeLabel = (timestamp: string) =>
  new Intl.DateTimeFormat('nb-NO', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Oslo',
  }).format(new Date(timestamp))

export function osloParts(value: Date) {
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Oslo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(value)
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)!.value
  return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`
}

export function osloInputToIso(input: string) {
  // Solve local wall-clock input against the zone rather than the browser's offset.
  const target = new Date(`${input}:00Z`).getTime()
  if (!Number.isFinite(target)) throw new Error('Velg en gyldig dato og tid')
  let instant = target
  for (let i = 0; i < 3; i++) {
    const local = new Date(`${osloParts(new Date(instant))}:00Z`).getTime()
    instant += target - local
  }
  if (osloParts(new Date(instant)) !== input)
    throw new Error('Tidspunktet finnes ikke ved overgang til sommertid. Velg et annet tidspunkt.')
  return new Date(instant).toISOString()
}
