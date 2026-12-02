// Lagrede besøksplaner uten eksterne kartkall. Serveren håndhever tildeling og kundetilgang.
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowDown, ArrowUp, Check, Footprints, Route, X } from 'lucide-react'
import { request } from '@/lib/api'
import type { Lead } from '@/lib/crmTypes'
import { demoTeam, type Member } from '@/lib/callQueues'
import { Button } from './ui/button'
import './visit-routes.css'

type Stop = { id: string; position: number; status: 'pending' | 'visited' | 'skipped'; lead: Lead }
type VisitRoute = {
  id: string
  name: string
  city: string
  mode: 'walk' | 'drive'
  note: string
  assignee_id: string | null
  active: boolean
  revision: number
  stops: Stop[]
  planned_stops: number
}
type Page = { items: VisitRoute[]; has_more: boolean }
// Demo state is separate from the authenticated API and survives opening a customer card.
const demoPlans = new Map<string, VisitRoute[]>()

export function VisitRoutes({
  projectId,
  demo,
  manager,
  leads,
  onLead,
}: {
  projectId: string
  demo: boolean
  manager: boolean
  leads: Lead[]
  onLead: (id: string) => void
}) {
  const [page, setPage] = useState<Page>({ items: [], has_more: false })
  const [offset, setOffset] = useState(0)
  const [version, setVersion] = useState(0)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [team, setTeam] = useState<Member[]>([])
  const [creating, setCreating] = useState(false)
  const [city, setCity] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const key = useRef(crypto.randomUUID())
  const lock = useRef(false)
  const root = `/projects/${projectId}/visit-routes`
  const eligible = leads.filter(
    (l) => !l.blocked && !['sold', 'declined'].includes(l.status) && l.city.trim(),
  )
  const cities = [...new Set(eligible.map((l) => l.city.trim().toLocaleUpperCase('nb')))].sort()
  const currentCity = city || cities[0] || ''
  const candidates = eligible
    .filter((l) => l.city.trim().toLocaleUpperCase('nb') === currentCity)
    .sort((a, b) => a.company.localeCompare(b.company, 'nb'))
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError('')
    if (demo) {
      const rows = demoPlans.get(projectId) || []
      setPage({ items: rows.slice(offset, offset + 20), has_more: rows.length > offset + 20 })
      setTeam(demoTeam)
      setLoading(false)
      return
    }
    Promise.all([
      request<Page>(`${root}?offset=${offset}`, { signal: controller.signal }),
      manager
        ? request<Member[]>(`/projects/${projectId}/team`, { signal: controller.signal })
        : Promise.resolve([]),
    ])
      .then(([data, members]) => {
        if (!controller.signal.aborted) {
          setPage(data)
          setTeam(members.filter((m) => m.role !== 'partner'))
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [projectId, root, demo, manager, offset, version])

  function changeSelection(ids: string[]) {
    setSelected(ids)
    key.current = crypto.randomUUID()
  }
  function move(index: number, delta: number) {
    const next = [...selected]
    ;[next[index], next[index + delta]] = [next[index + delta], next[index]]
    changeSelection(next)
  }
  async function mutate(action: () => Promise<void>, message: string) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await action()
      setVersion((v) => v + 1)
      setNotice(message)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kunne ikke lagre besøksruten.')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const input = {
      name: String(fields.get('name') || '').trim(),
      city: currentCity,
      mode: String(fields.get('mode')) as VisitRoute['mode'],
      note: String(fields.get('note') || '').trim(),
      assignee_id: String(fields.get('assignee') || '') || null,
      lead_ids: selected,
      idempotency_key: key.current,
    }
    if (!selected.length) {
      setError('Velg minst ett stopp.')
      return
    }
    await mutate(
      async () => {
        if (demo) {
          const route: VisitRoute = {
            ...input,
            id: crypto.randomUUID(),
            active: true,
            revision: 1,
            planned_stops: selected.length,
            stops: selected.map((id, index) => ({
              id: crypto.randomUUID(),
              position: index + 1,
              status: 'pending',
              lead: leads.find((l) => l.id === id)!,
            })),
          }
          demoPlans.set(projectId, [route, ...(demoPlans.get(projectId) || [])])
        } else await request(root, { method: 'POST', body: JSON.stringify(input) })
        setCreating(false)
        setSelected([])
        setOffset(0)
        key.current = crypto.randomUUID()
      },
      input.assignee_id
        ? 'Besøksruten er lagret og tildelt.'
        : 'Besøksruten er lagret. Tildel en selger når den er klar.',
    )
  }
  async function assign(route: VisitRoute, assignee_id: string | null, active = route.active) {
    await mutate(
      async () => {
        if (demo)
          demoPlans.set(
            projectId,
            (demoPlans.get(projectId) || []).map((r) =>
              r.id === route.id ? { ...r, assignee_id, active, revision: r.revision + 1 } : r,
            ),
          )
        else
          await request(`${root}/${route.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ expected_revision: route.revision, assignee_id, active }),
          })
      },
      active ? 'Tildelingen er oppdatert.' : 'Ruten er pauset og skjult for selgeren.',
    )
  }
  async function finish(route: VisitRoute, stop: Stop, status: 'visited' | 'skipped') {
    await mutate(
      async () => {
        if (demo)
          demoPlans.set(
            projectId,
            (demoPlans.get(projectId) || []).map((r) =>
              r.id === route.id
                ? { ...r, stops: r.stops.map((s) => (s.id === stop.id ? { ...s, status } : s)) }
                : r,
            ),
          )
        else
          await request(`${root}/${route.id}/stops/${stop.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ status }),
          })
      },
      status === 'visited' ? 'Besøket er registrert.' : 'Stoppet er hoppet over.',
    )
  }
  return (
    <section className="visit-routes" aria-label="Besøksruter">
      <header className="visit-heading">
        <div>
          <h2>
            <Route size={22} /> Besøksruter
          </h2>
          <p>
            {manager
              ? 'Planlegg stopp og gi selgeren tilgang når ruten er klar.'
              : 'Her finner du besøksrutene lederen har tildelt deg.'}
          </p>
        </div>
        {manager && (
          <Button disabled={busy} onClick={() => setCreating(!creating)}>
            {creating ? 'Lukk planlegging' : 'Ny besøksrute'}
          </Button>
        )}
      </header>
      <p className="visit-hint">
        Besøksplan med valgfri rekkefølge. Gangvei, kjøretid og navigasjon er ikke beregnet.
      </p>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {creating && manager && (
        <form
          className="visit-planner form-stack"
          onSubmit={create}
          onChange={() => {
            key.current = crypto.randomUUID()
          }}
        >
          <div className="visit-fields">
            <label>
              Navn på ruten
              <input
                name="name"
                required
                maxLength={100}
                placeholder="F.eks. Oslo sentrum – tirsdag"
                disabled={busy}
              />
            </label>
            <label>
              Sted
              <select
                aria-label="Sted"
                value={currentCity}
                onChange={(e) => {
                  setCity(e.target.value)
                  changeSelection([])
                }}
                disabled={busy}
              >
                {cities.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              Fremkomstmiddel
              <select name="mode" disabled={busy}>
                <option value="walk">Til fots</option>
                <option value="drive">Bil</option>
              </select>
            </label>
            <label>
              Ansvarlig selger
              <select name="assignee" disabled={busy}>
                <option value="">Ikke tildelt ennå</option>
                {team.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name || m.id}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p>
            Forslaget bruker kunder fra valgt by i det innlastede utvalget. Kontroller adresser og
            rekkefølge før tildeling. Selgeren må allerede ha tilgang til kundene.
          </p>
          <Button
            type="button"
            variant="outline"
            disabled={busy || !candidates.length}
            onClick={() => changeSelection(candidates.slice(0, 10).map((l) => l.id))}
          >
            <Footprints size={16} /> Foreslå opptil 10 stopp
          </Button>
          <div className="visit-candidates" aria-label="Velg stopp">
            {candidates.map((l) => (
              <label key={l.id}>
                <input
                  type="checkbox"
                  checked={selected.includes(l.id)}
                  disabled={busy || (selected.length >= 50 && !selected.includes(l.id))}
                  onChange={(e) =>
                    changeSelection(
                      e.target.checked ? [...selected, l.id] : selected.filter((id) => id !== l.id),
                    )
                  }
                />
                {l.company}
              </label>
            ))}
            {!candidates.length && <p>Ingen tilgjengelige kunder på dette stedet.</p>}
          </div>
          <ol className="visit-stop-list" aria-label="Rekkefølge på stopp">
            {selected.map((id, index) => (
              <li key={id}>
                <span>
                  {index + 1}. {leads.find((l) => l.id === id)?.company}
                </span>
                <div className="visit-actions">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Flytt stopp ${index + 1} opp`}
                    disabled={busy || index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp size={16} />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Flytt stopp ${index + 1} ned`}
                    disabled={busy || index === selected.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown size={16} />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Fjern stopp ${index + 1}`}
                    disabled={busy}
                    onClick={() => changeSelection(selected.filter((v) => v !== id))}
                  >
                    <X size={16} />
                  </Button>
                </div>
              </li>
            ))}
          </ol>
          <label>
            Praktisk informasjon
            <textarea
              name="note"
              maxLength={2000}
              placeholder="Oppmøtested, åpningstider eller annet selgeren trenger."
              disabled={busy}
            />
          </label>
          <Button disabled={busy || !selected.length} type="submit">
            Lagre besøksrute
          </Button>
        </form>
      )}
      {loading ? (
        <p role="status">Henter besøksruter…</p>
      ) : (
        !page.items.length && (
          <p className="empty-state">
            {manager
              ? 'Ingen besøksruter ennå. Lag et forslag og velg hvem som skal bruke det.'
              : 'Ingen besøksruter er tildelt deg ennå.'}
          </p>
        )
      )}
      {page.items.map((route) => (
        <article className="visit-plan" key={route.id}>
          <header>
            <h3>{route.name}</h3>
            <p>
              {route.city} · {route.mode === 'walk' ? 'Til fots' : 'Bil'} ·{' '}
              {route.stops.filter((s) => s.status !== 'pending').length}/{route.stops.length} stopp
              avsluttet{!route.active && ' · Pauset'}
            </p>
          </header>
          {route.note && <p>{route.note}</p>}
          {manager && (
            <div className="visit-assignment">
              <label>
                Tilgang til {route.name}
                <select
                  value={route.assignee_id || ''}
                  disabled={busy}
                  onChange={(e) => assign(route, e.target.value || null)}
                >
                  <option value="">Ikke tildelt</option>
                  {route.assignee_id && !team.some((m) => m.id === route.assignee_id) && (
                    <option value={route.assignee_id}>Tidligere medarbeider</option>
                  )}
                  {team.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name || m.id}
                    </option>
                  ))}
                </select>
              </label>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => assign(route, route.assignee_id, !route.active)}
              >
                {route.active ? 'Pause ruten' : 'Aktiver ruten'}
              </Button>
            </div>
          )}
          {route.planned_stops > route.stops.length && (
            <p role="status">
              Noen stopp er skjult fordi kundetilgangen er endret. Kontakt lederen.
            </p>
          )}
          <ol className="visit-stop-list">
            {route.stops.map((stop) => (
              <li key={stop.id}>
                <div>
                  <button className="visit-customer" onClick={() => onLead(stop.lead.id)}>
                    {stop.position}. {stop.lead.company}
                  </button>
                  <small>
                    {stop.lead.blocked
                      ? 'Kontakt reservert – ikke besøk'
                      : stop.status === 'visited'
                        ? 'Besøkt'
                        : stop.status === 'skipped'
                          ? 'Hoppet over'
                          : stop.lead.industry || stop.lead.city}
                  </small>
                </div>
                {stop.status === 'pending' && route.active && !stop.lead.blocked && (
                  <div className="visit-actions">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => finish(route, stop, 'visited')}
                      aria-label={`Besøkt ${stop.lead.company}`}
                    >
                      <Check size={16} /> Besøkt
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={() => finish(route, stop, 'skipped')}
                    >
                      Hopp over
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ol>
        </article>
      ))}
      {(offset > 0 || page.has_more) && (
        <div className="visit-actions">
          <Button
            variant="outline"
            disabled={busy || loading || !offset}
            onClick={() => setOffset((v) => Math.max(0, v - 20))}
          >
            Forrige ruter
          </Button>
          <Button
            variant="outline"
            disabled={busy || loading || !page.has_more}
            onClick={() => setOffset((v) => v + 20)}
          >
            Flere ruter
          </Button>
        </div>
      )}
    </section>
  )
}
