// Områdevisning for kunder med lenker til kart.
// Dette er ikke en verifisering av adressekoordinater eller leveringsdekning.

import { useMemo, useState } from 'react'
import { ArrowUpRight, MapPin, Search } from 'lucide-react'
import type { Lead } from '@/lib/crmTypes'
import { Button } from './ui/button'
import { VisitRoutes } from './VisitRoutes'

/** This is a geographic customer index, not a broadband coverage assessment.
 *  City bounds are deliberately approximate; no customer is plotted at a guessed address. */
const cityBounds: Record<string, string> = {
  OSLO: '10.60,59.85,10.90,60.00',
  BERGEN: '5.20,60.30,5.45,60.45',
  TRONDHEIM: '10.25,63.33,10.52,63.48',
  STAVANGER: '5.62,58.88,5.83,59.02',
  TROMSØ: '18.80,69.60,19.10,69.74',
  KRISTIANSAND: '7.85,58.09,8.15,58.23',
}

export function CustomerMap({
  leads,
  onLead,
  projectId,
  demo,
  manager,
}: {
  leads: Lead[]
  onLead: (id: string) => void
  projectId: string
  demo: boolean
  manager: boolean
}) {
  const [tab, setTab] = useState<'area' | 'routes'>('area')
  const [city, setCity] = useState('')
  const [query, setQuery] = useState('')
  const [showMap, setShowMap] = useState(false)
  const groups = useMemo(() => {
    const result = new Map<string, number>()
    leads.forEach((lead) => {
      const place = lead.city.trim().toUpperCase() || 'UKJENT STED'
      result.set(place, (result.get(place) || 0) + 1)
    })
    return [...result].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'nb'))
  }, [leads])
  const selected = city || groups[0]?.[0] || 'OSLO'
  const filtered = leads.filter(
    (lead) =>
      (lead.city.trim().toUpperCase() || 'UKJENT STED') === selected &&
      `${lead.company} ${lead.contact}`
        .toLocaleLowerCase('nb')
        .includes(query.toLocaleLowerCase('nb')),
  )
  const bounds = cityBounds[selected]
  return (
    <section className="geo-workspace" data-tour="customer-map">
      <div className="customer-workspace-tabs" role="group" aria-label="Kartvisning">
        <Button variant={tab === 'area' ? 'default' : 'outline'} onClick={() => setTab('area')}>
          Kunder på kart
        </Button>
        <Button variant={tab === 'routes' ? 'default' : 'outline'} onClick={() => setTab('routes')}>
          Besøksruter
        </Button>
      </div>
      <div hidden={tab !== 'routes'}>
        <VisitRoutes
          projectId={projectId}
          demo={demo}
          manager={manager}
          leads={leads}
          onLead={onLead}
        />
      </div>
      <div hidden={tab !== 'area'}>
        <div className="geo-toolbar">
          <label>
            Sted
            <select value={selected} onChange={(e) => setCity(e.target.value)}>
              {groups.length ? (
                groups.map(([name, count]) => (
                  <option key={name} value={name}>
                    {name} · {count} kunder
                  </option>
                ))
              ) : (
                <option>OSLO</option>
              )}
            </select>
          </label>
          <label className="geo-search">
            <Search size={16} />
            <input
              aria-label="Søk i kartets kunder"
              placeholder="Søk etter kunde eller kontakt…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
        </div>
        <div className="geo-split">
          <div className="geo-customers">
            <header>
              <strong>{selected}</strong>
              <span>{filtered.length} kunder</span>
            </header>
            {filtered.map((lead) => (
              <button key={lead.id} onClick={() => onLead(lead.id)}>
                <MapPin size={16} />
                <span>
                  <strong>{lead.company}</strong>
                  <small>{lead.contact || lead.industry || 'Åpne kundekortet'}</small>
                </span>
                <ArrowUpRight size={15} />
              </button>
            ))}
            {!filtered.length && <p className="empty-state">Ingen kunder på dette stedet.</p>}
          </div>
          <div className="geo-map">
            {showMap && bounds ? (
              <iframe
                title={'Kart over ' + selected}
                src={
                  'https://www.openstreetmap.org/export/embed.html?' +
                  new URLSearchParams({ bbox: bounds, layer: 'mapnik' })
                }
                loading="lazy"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="geo-placeholder">
                <MapPin size={34} />
                <h2>{selected === 'UKJENT STED' ? 'Sted mangler' : selected}</h2>
                <p>
                  Kundene er gruppert etter registrert by. Nøyaktige kundeadresser er ikke
                  kartfestet.
                </p>
                {bounds ? (
                  <Button onClick={() => setShowMap(true)}>Vis områdekart</Button>
                ) : selected !== 'UKJENT STED' ? (
                  <a
                    href={
                      'https://www.openstreetmap.org/search?query=' +
                      encodeURIComponent(selected + ', Norge')
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Søk etter stedet i OpenStreetMap <ArrowUpRight size={15} />
                  </a>
                ) : null}
              </div>
            )}
            <footer>
              Kart: © OpenStreetMap-bidragsytere. Områdevisningen viser ikke leverandørdekning
              eller nøyaktige kundeposisjoner.
            </footer>
          </div>
        </div>
      </div>
    </section>
  )
}
