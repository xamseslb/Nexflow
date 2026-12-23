import { createContext, useContext, useEffect, useRef, useState, type FormEvent } from 'react'
import type { Lead } from '@/lib/crmTypes'
import { request } from '@/lib/api'
import { useCommerce, type CatalogProduct } from '@/lib/commerce'
import { demoTeam, type Member } from '@/lib/callQueues'
import { specialistRequest, referralLabels, type Referral } from '@/lib/specialists'
import { osloInputToIso } from './activity/dates'
import { Button } from './ui/button'
import './specialistWork.css'

type Page = { items: Referral[]; has_more: boolean }
export type SpecialistDraft = { need: string; question: string }
export const SpecialistDraftContext = createContext<SpecialistDraft | undefined>(undefined)
const date = (v: string) =>
  new Date(v).toLocaleString('nb-NO', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Europe/Oslo',
  })

export function SpecialistCustomer({
  projectId,
  demo,
  lead,
}: {
  projectId: string
  demo: boolean
  lead: Lead
}) {
  const catalog = useCommerce<CatalogProduct[]>(projectId, demo, '/catalog')
  const [revision, setRevision] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('')
  const key = useRef(crypto.randomUUID()),
    lock = useRef(false)
  const draft = useContext(SpecialistDraftContext)
  const applied = useRef<SpecialistDraft | undefined>(undefined)
  const details = useRef<HTMLDetailsElement>(null)
  const [pendingDraft, setPendingDraft] = useState<SpecialistDraft>()
  function fillDraft(form: HTMLFormElement, suggestion: SpecialistDraft) {
    form.querySelector<HTMLTextAreaElement>('[name="need"]')!.value = suggestion.need
    form.querySelector<HTMLTextAreaElement>('[name="question"]')!.value = suggestion.question
    key.current = crypto.randomUUID()
    setPendingDraft(undefined)
    setNotice('Kontroller behovet og velg riktig tjeneste før du sender.')
    setError('')
  }
  useEffect(() => {
    const panel = details.current
    if (!draft || !panel || applied.current === draft) return
    panel.open = true
    const target = panel.querySelector('summary')
    target?.focus({ preventScroll: true })
    target?.scrollIntoView({ block: 'center' })
    const form = panel.querySelector('form')
    if (!form) return
    applied.current = draft
    const saved = new FormData(form)
    if (lock.current || Array.from(saved.values()).some(Boolean)) {
      setPendingDraft(draft)
      setNotice('')
    } else fillDraft(form, draft)
  }, [draft, catalog.data])
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (lock.current) return
    const form = e.currentTarget,
      data = new FormData(form)
    lock.current = true
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const service = catalog.data?.find((p) => p.id === data.get('service'))
      if (!service) throw new Error('Velg en aktiv tjeneste')
      const preferred = String(data.get('preferred') || '')
      const preferredAt = preferred ? osloInputToIso(preferred) : null
      if (preferredAt && new Date(preferredAt) <= new Date())
        throw new Error('Velg et fremtidig ønsket tidspunkt')
      await specialistRequest(
        projectId,
        demo,
        '',
        {
          method: 'POST',
          body: JSON.stringify({
            lead_id: lead.id,
            service_id: service.id,
            need: String(data.get('need')).trim(),
            question: String(data.get('question')).trim(),
            preferred_at: preferredAt,
            preferred_note: String(data.get('availability') || '').trim(),
            idempotency_key: key.current,
          }),
        },
        { company: lead.company, industry: lead.industry, city: lead.city },
        service.name,
      )
      key.current = crypto.randomUUID()
      form.reset()
      setPendingDraft(undefined)
      setRevision((v) => v + 1)
      setNotice(
        'Sendt til lederens fordeling. Du kan legge til en egen forespørsel for neste tjeneste.',
      )
    } catch (e) {
      setError((e as Error).message)
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  return (
    <section className="specialist-work" aria-label="Spesialistoppfølging">
      <h3>Spesialistoppfølging</h3>
      <p>Behold din egen oppfølging og send andre behov til riktig fagperson.</p>
      {!lead.blocked && lead.status !== 'declined' && (
        <details ref={details}>
          <summary>Be om spesialist</summary>
          {catalog.error ? (
            <p role="alert">Tjenestekatalogen kunne ikke lastes.</p>
          ) : !catalog.data ? (
            <p>Henter tjenester …</p>
          ) : !catalog.data.some((p) => p.active) ? (
            <p>Lederen må først legge inn tjenester og priser.</p>
          ) : (
            <form
              className="form-stack"
              onSubmit={create}
              onChange={() => {
                key.current = crypto.randomUUID()
              }}
            >
              {pendingDraft && (
                <div role="status">
                  <p>
                    Du har et utkast. Vil du erstatte behov og spørsmål med forslaget fra
                    ringemodus?
                  </p>
                  <p>{pendingDraft.need}</p>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={(e) => fillDraft(e.currentTarget.form!, pendingDraft)}
                  >
                    Erstatt tekst
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => setPendingDraft(undefined)}
                  >
                    Behold utkast
                  </Button>
                </div>
              )}
              {draft && notice && <small role="status">{notice}</small>}
              <label>
                Tjeneste
                <select aria-label="Tjeneste" name="service" required disabled={busy}>
                  <option value="">Velg tjeneste</option>
                  {catalog.data
                    .filter((p) => p.active)
                    .map((p) => (
                      <option value={p.id} key={p.id}>
                        {p.name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Hva ønsker kunden å oppnå?
                <textarea
                  name="need"
                  required
                  minLength={3}
                  maxLength={2000}
                  rows={2}
                  disabled={busy}
                />
              </label>
              <label>
                Hva må spesialisten avklare?
                <textarea
                  name="question"
                  required
                  minLength={3}
                  maxLength={1000}
                  rows={2}
                  disabled={busy}
                />
              </label>
              <label>
                Ønsket tidspunkt (norsk tid, valgfritt)
                <input name="preferred" type="datetime-local" disabled={busy} />
              </label>
              <label>
                Alternative tider eller praktisk informasjon
                <input name="availability" maxLength={500} disabled={busy} />
              </label>
              <small>
                En forespørsel er ikke et booket møte. Lederen fordeler den; tidspunkt avtales
                separat.
              </small>
              <Button disabled={busy || !!pendingDraft}>Send til spesialistfordeling</Button>
            </form>
          )}
        </details>
      )}
      {error && <p role="alert">{error}</p>}
      {!draft && notice && <p role="status">{notice}</p>}
      <SpecialistInbox
        key={lead.id}
        projectId={projectId}
        demo={demo}
        leadId={lead.id}
        revision={revision}
      />
    </section>
  )
}

export function SpecialistInbox({
  projectId,
  demo,
  manager = false,
  leadId,
  revision = 0,
}: {
  projectId: string
  demo: boolean
  manager?: boolean
  leadId?: string
  revision?: number
}) {
  const [page, setPage] = useState(0),
    [all, setAll] = useState(false),
    [version, setVersion] = useState(0)
  const [data, setData] = useState<Page>(),
    [error, setError] = useState(''),
    [team, setTeam] = useState<Member[]>([])
  useEffect(() => {
    let cancelled = false
    setData(undefined)
    setError('')
    const query = new URLSearchParams({
      page: String(page),
      status: all ? 'all' : 'open',
      ...(leadId ? { lead_id: leadId } : {}),
    })
    specialistRequest<Page>(projectId, demo, `?${query}`)
      .then((v) => {
        if (!cancelled) setData(v)
      })
      .catch((e) => {
        if (!cancelled) setError(e.message)
      })
    return () => {
      cancelled = true
    }
  }, [projectId, demo, leadId, page, all, version, revision])
  useEffect(() => {
    if (!manager) return
    let cancelled = false
    ;(demo ? Promise.resolve(demoTeam) : request<Member[]>(`/projects/${projectId}/team`))
      .then((v) => {
        if (!cancelled)
          setTeam(
            v.filter((m) => ['seller', 'booker', 'closer', 'leader', 'admin'].includes(m.role)),
          )
      })
      .catch((e) => {
        if (!cancelled) setError(e.message)
      })
    return () => {
      cancelled = true
    }
  }, [projectId, demo, manager])
  return (
    <section
      className={leadId ? '' : 'specialist-work'}
      aria-label={leadId ? 'Kundens spesialistforespørsler' : 'Spesialistfordeling'}
    >
      {!leadId && (
        <>
          <h2>{manager ? 'Spesialistfordeling' : 'Mine spesialistforespørsler'}</h2>
          <p>
            {manager
              ? 'Fordel hvert tjenestebehov til en ansvarlig medarbeider.'
              : 'Forespørsler du har sendt eller fått tildelt.'}
          </p>
        </>
      )}
      <label className="specialist-meta">
        <input
          style={{ width: 'auto' }}
          type="checkbox"
          checked={all}
          onChange={(e) => {
            setAll(e.target.checked)
            setPage(0)
          }}
        />
        Vis også avsluttede forespørsler
      </label>
      {error ? (
        <p role="alert">
          {error}{' '}
          <Button variant="ghost" size="sm" onClick={() => setVersion((v) => v + 1)}>
            Prøv igjen
          </Button>
        </p>
      ) : !data ? (
        <p role="status">Henter forespørsler …</p>
      ) : !data.items.length ? (
        <p>Ingen spesialistforespørsler i utvalget.</p>
      ) : (
        data.items.map((row) => (
          <ReferralCard
            key={`${row.id}:${row.version}`}
            row={row}
            manager={manager}
            canAct={!leadId && (manager || Boolean(row.can_manage))}
            team={team}
            projectId={projectId}
            demo={demo}
            onSaved={() => setVersion((v) => v + 1)}
          />
        ))
      )}
      {(page > 0 || data?.has_more) && (
        <div className="specialist-meta">
          <Button size="sm" disabled={!page} onClick={() => setPage((v) => v - 1)}>
            Forrige forespørsler
          </Button>
          <Button size="sm" disabled={!data?.has_more} onClick={() => setPage((v) => v + 1)}>
            Neste forespørsler
          </Button>
        </div>
      )}
    </section>
  )
}

function ReferralCard({
  row,
  manager,
  canAct,
  team,
  projectId,
  demo,
  onSaved,
}: {
  row: Referral
  manager: boolean
  canAct: boolean
  team: Member[]
  projectId: string
  demo: boolean
  onSaved: () => void
}) {
  const [assignee, setAssignee] = useState(row.assignee_id || ''),
    [note, setNote] = useState(row.resolution),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const lock = useRef(false)
  async function save(status: Referral['status']) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    try {
      await specialistRequest(projectId, demo, `/${row.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          expected_version: row.version,
          assignee_id: assignee || null,
          status,
          resolution: note.trim(),
        }),
      })
      onSaved()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  return (
    <article>
      <div className="specialist-meta">
        <strong>{row.service_name}</strong>
        <small>{referralLabels[row.status]}</small>
      </div>
      <p>
        {row.customer.company} · {row.customer.industry || row.customer.city}
      </p>
      <p>{row.need}</p>
      <details>
        <summary>Behov og avklaring</summary>
        <p>
          <strong>Avklar:</strong> {row.question}
        </p>
        <p>
          {row.preferred_at ? `Ønsket tid: ${date(row.preferred_at)}` : 'Ingen bestemt tid ønsket.'}{' '}
          {row.preferred_note}
        </p>
        <small>
          Ønsket tid er ikke en møtebekreftelse. Kundens øvrige ringeliste og private historikk
          overføres ikke.
        </small>
        {row.resolution && <p>Resultat: {row.resolution}</p>}
      </details>
      {canAct && ['pending', 'assigned'].includes(row.status) && (
        <details>
          <summary>{manager ? 'Fordel eller avslutt' : 'Registrer resultat'}</summary>
          <div className="form-stack">
            {manager && (
              <label>
                Ansvarlig spesialist
                <select
                  value={assignee}
                  onChange={(e) => setAssignee(e.target.value)}
                  disabled={busy}
                >
                  <option value="">Velg medarbeider</option>
                  {team.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name || m.id} · {m.role}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Resultat / beskjed til selger
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={2000}
                rows={2}
                disabled={busy}
              />
            </label>
            <div className="specialist-meta">
              {manager && (
                <Button disabled={busy || !assignee} onClick={() => save('assigned')}>
                  Tildel spesialist
                </Button>
              )}
              <Button
                variant="outline"
                disabled={busy || note.trim().length < 3}
                onClick={() => save('done')}
              >
                Fullfør forespørsel
              </Button>
              <Button
                variant="ghost"
                disabled={busy || note.trim().length < 3}
                onClick={() => save('cancelled')}
              >
                Avbryt forespørsel
              </Button>
            </div>
            {error && <p role="alert">{error}</p>}
          </div>
        </details>
      )}
    </article>
  )
}
