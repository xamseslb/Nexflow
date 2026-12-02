// Faste årsakskoder gjør avslag sammenlignbare i statistikken. Fritekst lagres som samtalenotat.
export const declineReasons = {
  no_need: 'Ikke behov',
  price: 'For dyrt',
  existing_supplier: 'Har leverandør',
  timing: 'Feil tidspunkt',
  other: 'Annet',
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
