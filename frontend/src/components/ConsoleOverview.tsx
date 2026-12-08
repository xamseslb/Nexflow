// Oppsummering av leadstatus, neste møter og innganger til arbeidslistene.
// Handlinger sendes opp til App.tsx gjennom props.

import {
  ArrowRight,
  CalendarDays,
  ChevronRight,
  Phone,
  PhoneCall,
  TrendingUp,
  Wallet,
} from 'lucide-react'
import type { Lead } from '@/lib/crmTypes'

type Props = {
  leads: Lead[]
  onLeads: (filter?: string) => void
  onFollowUps: () => void
  onSales: () => void
}

const day = new Intl.DateTimeFormat('nb-NO', { day: 'numeric', month: 'short' })
const hour = new Intl.DateTimeFormat('nb-NO', { hour: '2-digit', minute: '2-digit' })

export function ConsoleOverview({ leads, onLeads, onFollowUps, onSales }: Props) {
  const upcoming = leads
    .filter((lead) => lead.status === 'callback' && lead.callback_at && !lead.blocked)
    .sort((a, b) => a.callback_at!.localeCompare(b.callback_at!))
  const count = (status: string) => leads.filter((l) => !l.blocked && l.status === status).length
  const sold = count('sold')
  const stages = [
    { status: 'new', label: 'Nye leads', count: count('new') },
    { status: 'callback', label: 'Ring tilbake', count: count('callback') },
    { status: 'sold', label: 'Solgt', count: sold },
  ]
  const max = Math.max(1, ...stages.map((s) => s.count))
  const metrics = [
    {
      label: 'Klar til oppfølging',
      value: count('new') + count('callback'),
      icon: Phone,
      action: () => onLeads('available'),
    },
    {
      label: 'Ring tilbake',
      value: count('callback'),
      icon: PhoneCall,
      action: () => onLeads('callback'),
    },
    {
      label: 'Planlagte oppringinger',
      value: upcoming.length,
      icon: CalendarDays,
      action: onFollowUps,
    },
    {
      label: 'Kunder med avtale',
      value: sold,
      icon: Wallet,
      action: onSales,
    },
  ]

  return (
    <div className="daybook">
      <div className="day-metrics">
        {metrics.map(({ label, value, icon: Icon, action }) => (
          <button key={label} onClick={action}>
            <span>
              <Icon size={16} />
              {label}
            </span>
            <strong>{value}</strong>
            <ChevronRight size={16} />
          </button>
        ))}
      </div>
      <div className="day-panels">
        <section className="day-panel">
          <header>
            <h2>Leadstatus</h2>
            <button onClick={() => onLeads()}>
              Åpne ringelisten <ArrowRight size={15} />
            </button>
          </header>
          <div className="console-pipeline">
            {stages.map((stage) => (
              <button
                key={stage.status}
                className={'pipeline-stage pipeline-stage-' + stage.status}
                onClick={() => onLeads(stage.status)}
                aria-label={stage.label + ': ' + stage.count + ' leads. Vis i ringelisten'}
              >
                <span className="pipeline-label">{stage.label}</span>
                <span className="stage-track" aria-hidden="true">
                  <span style={{ width: (stage.count / max) * 100 + '%' }} />
                </span>
                <strong>{stage.count}</strong>
              </button>
            ))}
          </div>
          <footer>
            <TrendingUp size={16} />
            {sold} av {leads.length} leads har status solgt ·{' '}
            {leads.length ? Math.round((sold / leads.length) * 100) : 0} %
          </footer>
        </section>
        <section className="day-panel">
          <header>
            <h2>Neste oppringinger</h2>
            <button onClick={onFollowUps}>
              Se oppfølginger <ArrowRight size={15} />
            </button>
          </header>
          {upcoming.slice(0, 2).map((m) => (
            <button
              type="button"
              key={m.id}
              className="day-appointment"
              onClick={() => onLeads('callback')}
            >
              <time dateTime={m.callback_at!}>
                {hour.format(new Date(m.callback_at!))}
                <small>{day.format(new Date(m.callback_at!))}</small>
              </time>
              <div>
                <strong>{m.company}</strong>
                <small>Oppringing</small>
              </div>
              <ChevronRight size={16} />
            </button>
          ))}
          {!upcoming.length && (
            <p className="day-empty">
              Ingen oppringinger planlagt. Sett oppfølging fra kundekortet når kunden skal kontaktes
              igjen.
            </p>
          )}
          <footer>
            <Wallet size={16} />
            Registrer avtalen så snart kunden har takket ja.
          </footer>
        </section>
      </div>
    </div>
  )
}
