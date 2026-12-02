// Delte dialoger for registrering av lead, møte og samtaleutfall.
// App.tsx sender inn hendelsesbehandlere og styrer dialogenes livssyklus.

import type { FormEventHandler } from 'react'
import { CalendarDays, Loader2 } from 'lucide-react'
import { Button } from './ui/button'
import { Dialog } from './ui/dialog'

export type WorkspaceDialog =
  | 'lead'
  | 'sale'
  | 'meeting'
  | 'help'
  | 'pick-meeting'
  | 'pick-sale'
  | null
type Props = {
  modal: WorkspaceDialog
  demo: boolean
  online: boolean
  busy: boolean
  error: string
  company?: string
  closers: { id: string; name: string }[]
  closeLead: () => void
  closeRegistration: () => void
  submitLead: FormEventHandler<HTMLFormElement>
  submitMeeting: FormEventHandler<HTMLFormElement>
}

// The workspace owns reservations and saves. Closing a form can return to the lead
// card or the originating page, depending on where the seller started.
export function RegistrationDialogs({
  modal,
  demo,
  busy,
  online,
  error,
  company,
  closers,
  closeLead,
  closeRegistration,
  submitLead,
  submitMeeting,
}: Props) {
  return (
    <>
      <Dialog
        open={modal === 'lead'}
        onOpenChange={(open) => !open && closeLead()}
        title="Nytt lead"
        description={
          demo
            ? 'Bruk kun fiktive opplysninger i demonstrasjonen.'
            : 'Leadet knyttes til det aktive prosjektet.'
        }
      >
        <form className="form-stack" onSubmit={submitLead}>
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          <label>
            Bedrift / navn
            <input name="company" required maxLength={200} placeholder="Bedrift AS" />
          </label>
          <label>
            Kontaktperson
            <input name="contact" maxLength={200} placeholder="Fornavn Etternavn" />
          </label>
          <div className="form-columns">
            <label>
              Telefon
              <input
                name="phone"
                type="tel"
                required
                pattern="\+[1-9][0-9]{7,14}"
                placeholder="+47…"
              />
            </label>
            <label>
              Type
              <select name="kind">
                <option value="b2b">Bedrift (B2B)</option>
                <option value="b2c">Forbruker (B2C)</option>
              </select>
            </label>
          </div>
          <label>
            Organisasjonsnummer (valgfritt)
            <input
              name="org_number"
              inputMode="numeric"
              pattern="[0-9]{9}"
              placeholder="9 siffer"
            />
          </label>
          <Button disabled={busy || !online}>
            {busy && <Loader2 className="animate-spin" />}Legg til lead
          </Button>
        </form>
      </Dialog>
      <Dialog
        open={modal === 'meeting'}
        onOpenChange={(open) => !open && closeRegistration()}
        title="Book kvalifiseringsmøte"
        description={`${company || ''} · 30 minutter. Kalenderutsending er foreløpig ikke aktivert.`}
      >
        <form className="form-stack" onSubmit={submitMeeting}>
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          <label>
            Tidspunkt
            <input name="starts" type="datetime-local" required />
          </label>
          <label>
            Closer
            <select name="closer" required>
              <option value="">Velg closer</option>
              {closers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Behov
            <input
              name="needs"
              required
              maxLength={1000}
              placeholder="Hva ønsker kunden å oppnå?"
            />
          </label>
          <div className="form-columns">
            <label>
              Budsjett
              <input name="budget" required maxLength={200} />
            </label>
            <label>
              Beslutningstaker
              <input name="decision" required maxLength={200} />
            </label>
          </div>
          <label>
            Tidslinje
            <input name="timeline" required maxLength={200} />
          </label>
          <Button disabled={busy || !online}>
            Registrer møte <CalendarDays />
          </Button>
        </form>
      </Dialog>
    </>
  )
}
