// Faste årsakskoder gjør avslag sammenlignbare i statistikken. Fritekst lagres som samtalenotat.
export const declineReasons = {
  no_need: 'Ikke behov',
  price: 'For dyrt',
  existing_supplier: 'Har leverandør',
  timing: 'Feil tidspunkt',
  other: 'Annet',
  do_not_contact: 'Kunden ber om ikke å bli kontaktet',
} as const
export type DeclineReasonCode = keyof typeof declineReasons
export function DeclineReason({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  return (
    <label className="form-label">
      Hvorfor ble det nei?
      <select
        required
        aria-label="Avslagsårsak"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">Velg årsak …</option>
        {Object.entries(declineReasons).map(([id, text]) => (
          <option key={id} value={id}>
            {text}
          </option>
        ))}
      </select>
      <small>Utdyp gjerne kundens svar i samtalenotatet.</small>
    </label>
  )
}

/** Optional date only for a timing objection. Both call surfaces share this UI. */
export function DeclineTiming({
  reason,
  value,
  onChange,
}: {
  reason: string
  value: string
  onChange: (value: string) => void
}) {
  if (reason === 'do_not_contact')
    return (
      <p role="status">
        Kontakt pauses straks. Skriv kundens begrunnelse i samtalenotatet; lederen gjennomgår saken
        i Kvalitetskontroll.
      </p>
    )
  if (reason === 'price')
    return <p>Kunden legges under «For dyrt» for senere kampanjer og tas ut av aktiv ringekø.</p>
  if (reason !== 'timing') return null
  return (
    <div className="form-stack">
      <label>
        Når er kunden aktuell igjen? (norsk tid)
        <input type="datetime-local" value={value} onChange={(e) => onChange(e.target.value)} />
      </label>
      <div className="cq-actions">
        {[1, 3, 6].map((months) => (
          <button
            type="button"
            key={months}
            onClick={() => {
              const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Oslo' }).format(
                new Date(),
              )
              const date = new Date(day + 'T12:00:00Z')
              const originalDay = date.getUTCDate()
              date.setUTCDate(1)
              date.setUTCMonth(date.getUTCMonth() + months)
              const end = new Date(date)
              end.setUTCMonth(end.getUTCMonth() + 1)
              end.setUTCDate(0)
              date.setUTCDate(Math.min(originalDay, end.getUTCDate()))
              onChange(date.toISOString().slice(0, 10) + 'T09:00')
            }}
          >
            Om {months} {months === 1 ? 'måned' : 'måneder'}
          </button>
        ))}
        {value && (
          <button type="button" onClick={() => onChange('')}>
            Uten dato
          </button>
        )}
      </div>
      <small>
        {value
          ? 'Kunden holdes ute av ringekøen frem til valgt tidspunkt og blir deretter tilgjengelig automatisk.'
          : 'Uten dato flyttes kunden til bunnen av køen. Velg dato når kunden ønsker kontakt senere.'}
      </small>
    </div>
  )
}
