// Selgerens avtaleforslag med beløp og kundesvar sendes til intern lederkontroll.
// Ingen produktkatalog kreves. Registrering er ikke kundesignering.

import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { commerceRequest, type CommerceProps, type Order } from '@/lib/commerce'
import { CommerceError } from './shared'
import { osloInputToIso } from '@/components/activity/dates'

export function AgreementForm({
  projectId,
  demo,
  leads,
  initialLeadId,
  onSaved,
}: Pick<CommerceProps, 'projectId' | 'demo' | 'leads'> & {
  initialLeadId?: string
  onSaved: (order: Order) => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [key] = useState(() => crypto.randomUUID())
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const data = new FormData(event.currentTarget)
    const price = Math.round(Number(data.get('price')) * 100)
    const monthly = Math.round(Number(data.get('monthly') || 0) * 100)
    if (
      !Number.isSafeInteger(price) ||
      price <= 0 ||
      !Number.isSafeInteger(monthly) ||
      monthly < 0
    ) {
      setError('Oppgi avtalt pris i kroner.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const saved = await commerceRequest<Order>(
        projectId,
        demo,
        '/agreements',
        {
          method: 'POST',
          body: JSON.stringify({
            lead_id: data.get('lead'),
            description: String(data.get('description')).trim(),
            price_ore: price,
            monthly_price_ore: monthly,
            price_includes_vat: data.get('vat') === 'included',
            evidence: String(data.get('evidence')).trim(),
            note: String(data.get('note') || '').trim(),
            due_at: data.get('due') ? osloInputToIso(String(data.get('due'))) : null,
            idempotency_key: key,
          }),
        },
        leads,
      )
      onSaved(saved)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kunne ikke registrere avtalen.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="commerce-form crm-commerce-form crm-agreement-form" onSubmit={save}>
      <label>
        Kunde
        <select
          name="lead"
          aria-label="Kunde"
          required
          defaultValue={initialLeadId || ''}
          autoFocus
        >
          <option value="" disabled>
            Velg kunde …
          </option>
          {leads.map((lead) => (
            <option key={lead.id} value={lead.id} disabled={lead.blocked || lead.review_required}>
              {lead.company}
              {lead.blocked ? ' · Sperret' : lead.review_required ? ' · Må gjennomgås' : ''}
            </option>
          ))}
        </select>
      </label>
      <label>
        Hva er avtalt?
        <textarea
          name="description"
          required
          minLength={3}
          maxLength={1000}
          defaultValue="Ny nettside"
          placeholder="Ny nettside med fem sider og kontaktskjema"
        />
      </label>
      <div className="commerce-form-grid">
        <label>
          Avtalt pris (kr)
          <input
            name="price"
            type="number"
            min="0.01"
            max="10000000"
            step="0.01"
            required
            inputMode="decimal"
          />
        </label>
        <label>
          Prisgrunnlag
          <select name="vat" defaultValue="excluded">
            <option value="excluded">Ekskl. mva.</option>
            <option value="included">Inkl. mva.</option>
          </select>
        </label>
      </div>
      <label>
        Kundens bekreftelse
        <input
          name="evidence"
          aria-label="Kundens bekreftelse"
          required
          minLength={3}
          maxLength={4000}
          placeholder="F.eks. e-post fra kunden 2. desember"
        />
        <small>Beskriv kundens svar for lederen. Dette registrerer ikke en BankID-signatur.</small>
      </label>
      <details>
        <summary>Drift, oppfølging og notat (valgfritt)</summary>
        <div className="commerce-form">
          <label>
            Månedlig drift (kr)
            <input
              name="monthly"
              aria-label="Månedlig drift (kr)"
              type="number"
              min="0"
              max="10000000"
              step="0.01"
              inputMode="decimal"
              defaultValue="0"
            />
            <small>Samme prisgrunnlag som nettsiden. Vises separat fra engangsbeløpet.</small>
          </label>
          <label>
            Neste oppfølging (norsk tid)
            <input name="due" type="datetime-local" />
          </label>
          <label>
            Internt notat
            <textarea
              name="note"
              maxLength={4000}
              placeholder="Leveranse, kontaktperson eller neste steg …"
            />
          </label>
        </div>
      </details>
      {error && <CommerceError message={error} />}
      <div className="commerce-form-actions">
        <small className="commerce-muted">
          {demo
            ? 'Lagres bare i demonstrasjonen.'
            : 'Lagres til lederkontroll. Kundesignering gjenstår. Ingen melding sendes.'}
        </small>
        <Button disabled={busy}>{busy ? 'Lagrer …' : 'Send til lederkontroll'}</Button>
      </div>
    </form>
  )
}
