// Personlig/teamstatistikk med periodevalg og fiktivt demodatagrunnlag.
// Produksjonstallene kommer fra activity_insights.py.

import { useEffect, useState } from 'react'
import {
  ArrowDown,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Phone,
  RefreshCw,
  TrendingUp,
} from 'lucide-react'
import { declineReasons } from '../DeclineReason'
import { request } from '@/lib/api'
import type { Sale } from '@/lib/crmTypes'
import type { CallEntry } from '@/components/CallHistory'
import { commerceRequest, type OrderPage } from '@/lib/commerce'
import { addDays, dateLabel, osloDay, periodRange, shiftMonth } from './dates'
import './activity.css'

type Metrics = {
  user_id: string
  name: string
  calls: number
  answered: number
  sales: number
  revenue_ore: number
  orders: number
  confirmed_orders: number
  answer_rate: number | null
  sales_per_answer: number | null
  talk_seconds: number | null
  measured_calls?: number
  work_seconds: number | null
}
export type Statistics = {
  decline_reasons?: { reason: string; count: number }[]
  totals: Metrics
  leaderboard: Metrics[]
  active_days: number
  generated_at: string
  days: { date: string; calls: number; talk_seconds?: number | null }[]
  hours: { hour: number; calls: number; talk_seconds?: number | null }[]
  definitions: Record<string, string>
  telephony_connected: boolean
}
const percentage = (value: number | null) =>
  value === null ? '—' : `${value.toLocaleString('nb-NO')} %`
const count = (value: number) => value.toLocaleString('nb-NO')

const minutes = (seconds: number | null | undefined) =>
  seconds == null
    ? 'Ikke målt'
    : `${(seconds / 60).toLocaleString('nb-NO', { maximumFractionDigits: 1 })} min`
const measuredTotal = (records: CallEntry[]) => {
  const measured = records.filter((call) => call.talk_seconds != null)
  return measured.length ? measured.reduce((sum, call) => sum + call.talk_seconds!, 0) : null
}

// The chart has its own period and request, so changing KPI dates does not reset it.
function StatisticsCharts({
  projectId,
  demo,
  scope,
  revision,
  demoSales,
  demoCalls,
}: {
  projectId: string
  demo: boolean
  scope: 'mine' | 'team'
  revision: number
  demoSales?: Sale[]
  demoCalls?: Record<string, CallEntry[]>
}) {
  const [period, setPeriod] = useState<'day' | 'week' | 'month'>('week')
  const [day, setDay] = useState(osloDay)
  const [resolution, setResolution] = useState<'hours' | 'days'>('hours')
  const [data, setData] = useState<Statistics | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const range = periodRange(day, period)
  useEffect(() => {
    const controller = new AbortController()
    setData(null)
    setError('')
    const pending = demo
      ? loadDemoStatistics(
          projectId,
          range.start,
          range.end,
          scope === 'team',
          demoSales,
          demoCalls,
        )
      : request<Statistics>(
          `/projects/${projectId}/activity-statistics?${new URLSearchParams({ ...range, scope })}`,
          { signal: controller.signal },
        )
    pending
      .then((result) => {
        if (!controller.signal.aborted) setData(result)
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message)
      })
    return () => controller.abort()
  }, [projectId, demo, range.start, range.end, scope, revision, attempt, demoSales, demoCalls])
  const series = data
    ? resolution === 'days'
      ? data.days.map((row) => ({ ...row, label: dateLabel(row.date) }))
      : data.hours.map((row) => ({ ...row, label: `${String(row.hour).padStart(2, '0')}:00` }))
    : []
  return (
    <section aria-label="Aktivitetsgrafer">
      <div className="activity-toolbar">
        <div>
          <h3>Aktivitet over tid</h3>
          <p>Grafene har egen periode, uavhengig av nøkkeltallene over.</p>
        </div>
        <div className="activity-actions">
          <div className="activity-segment" role="group" aria-label="Grafperiode">
            {(['day', 'week', 'month'] as const).map((value) => (
              <button key={value} aria-pressed={period === value} onClick={() => setPeriod(value)}>
                {{ day: 'Dag', week: 'Uke', month: 'Måned' }[value]}
              </button>
            ))}
          </div>
          <div className="activity-date-controls">
            <input
              type="date"
              aria-label="Dato i grafperioden"
              value={day}
              onChange={(e) => e.target.value && setDay(e.target.value)}
            />
          </div>
          <div className="activity-segment" role="group" aria-label="Diagramoppløsning">
            <button aria-pressed={resolution === 'hours'} onClick={() => setResolution('hours')}>
              Klokkeslett
            </button>
            <button aria-pressed={resolution === 'days'} onClick={() => setResolution('days')}>
              Dager
            </button>
          </div>
        </div>
      </div>
      <p className="activity-period-caption">
        {dateLabel(range.start, { year: 'numeric' })} – {dateLabel(range.end, { year: 'numeric' })}{' '}
        · Norsk tid{resolution === 'hours' && ' · Samme klokkeslett summeres på tvers av dagene'}
      </p>
      {error ? (
        <div role="alert" className="activity-error">
          {error}
          <button onClick={() => setAttempt((value) => value + 1)}>Prøv igjen</button>
        </div>
      ) : !data ? (
        <p role="status">Henter grafer …</p>
      ) : (
        (['calls', 'talk_seconds'] as const).map((metric) => {
          const isTalk = metric === 'talk_seconds'
          const title = isTalk ? 'Manuelt målt samtaletid' : 'Registrerte ringeforsøk'
          const max = Math.max(1, ...series.map((row) => row[metric] || 0))
          const valueLabel = (value: number | null | undefined) =>
            isTalk ? minutes(value) : `${value || 0} ringeforsøk`
          return (
            <div className="activity-chart-panel" key={metric}>
              <div className="activity-chart-heading">
                <h3>{title}</h3>
                <strong>{valueLabel(data.totals[metric])}</strong>
              </div>
              {isTalk && (
                <p className="activity-quiet">
                  Målt i {data.totals.measured_calls || 0} av {data.totals.calls} samtaler. Fordelt
                  etter når utfallet ble lagret.
                </p>
              )}
              <div
                className="activity-chart"
                role="img"
                aria-label={`${title} fordelt på ${resolution === 'hours' ? 'klokkeslett' : 'dager'}. Detaljer i tabellen under.`}
              >
                {series.map((row, index) => (
                  <div
                    key={row.label}
                    className="activity-bar-column"
                    title={`${row.label}: ${valueLabel(row[metric])}`}
                  >
                    <div className="activity-bar-track">
                      <i style={{ height: `${((row[metric] || 0) / max) * 100}%` }} />
                    </div>
                    <span>
                      {series.length <= 7 || index % Math.ceil(series.length / 8) === 0
                        ? row.label
                        : ''}
                    </span>
                  </div>
                ))}
              </div>
              {isTalk && data.totals.talk_seconds == null && (
                <p className="activity-quiet">
                  Ingen målt samtaletid i perioden. Start og stopp den manuelle timeren i
                  ringemodus.
                </p>
              )}
              <details className="activity-data-details">
                <summary>Vis {isTalk ? 'samtaletid' : 'ringeforsøk'} i tabell</summary>
                <div className="activity-table-wrap">
                  <table className="activity-table">
                    <thead>
                      <tr>
                        <th>{resolution === 'hours' ? 'Klokkeslett' : 'Dato'}</th>
                        <th>{title}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {series.map((row) => (
                        <tr key={row.label}>
                          <td>{row.label}</td>
                          <td>{valueLabel(row[metric])}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </div>
          )
        })
      )}
      <p className="activity-quiet">Automatisk telefonimåling og arbeidstid er ikke tilkoblet.</p>
    </section>
  )
}

// Separate, visibly labeled examples. The live request path never uses these as fallback.
export function demoStatistics(start: string, end: string, team: boolean): Statistics {
  const dates: string[] = []
  for (let date = start; date <= end; date = addDays(date, 1)) dates.push(date)
  const days = dates.map((date, index) => ({
    date,
    calls: index % 7 < 5 ? 12 + ((index * 7) % 21) : 0,
  }))
  const calls = days.reduce((total, row) => total + row.calls, 0)
  const answered = Math.round(calls * 0.46)
  const sales = Math.floor(answered / 12)
  const me: Metrics = {
    user_id: 'demo-me',
    name: 'Deg',
    calls,
    answered,
    sales,
    revenue_ore: sales * 149000,
    orders: sales * 3,
    confirmed_orders: sales,
    answer_rate: calls ? Math.round((answered / calls) * 1000) / 10 : null,
    sales_per_answer: answered ? Math.round((sales / answered) * 1000) / 10 : null,
    talk_seconds: null,
    work_seconds: null,
  }
  const hours = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    calls: hour >= 9 && hour <= 16 ? Math.floor(calls / 8) : 0,
  }))
  hours[9].calls += calls - hours.reduce((total, row) => total + row.calls, 0)
  return {
    totals: me,
    leaderboard: team
      ? [
          me,
          {
            ...me,
            user_id: 'demo-colleague',
            name: 'Eksempelselger',
            calls: 0,
            answered: 0,
            sales: 0,
            revenue_ore: 0,
            orders: 0,
            confirmed_orders: 0,
            answer_rate: null,
            sales_per_answer: null,
          },
        ]
      : [me],
    active_days: days.filter((row) => row.calls > 0).length,
    generated_at: new Date().toISOString(),
    days,
    hours,
    telephony_connected: false,
    definitions: {
      calls: 'Lagrede samtaleutfall i valgt periode.',
      answered: 'Alle lagrede utfall unntatt «Ikke svar».',
      sales: 'Registrerte salg i valgt periode.',
      orders: 'Ordre opprettet i perioden, med nåværende status.',
    },
  }
}

export async function loadDemoStatistics(
  projectId: string,
  start: string,
  end: string,
  team: boolean,
  sales?: Sale[],
  calls?: Record<string, CallEntry[]>,
): Promise<Statistics> {
  if (!sales || !calls) return demoStatistics(start, end, team)
  const result = demoStatistics(start, end, team)
  const inPeriod = (instant: string) => {
    const date = osloDay(new Date(instant))
    return date >= start && date <= end
  }
  const records = Object.values(calls)
    .flat()
    .filter((call) => inPeriod(call.completed_at))
  const recordedSales = sales.filter((sale) => inPeriod(sale.created_at))
  result.days.forEach((day) => {
    const grouped = records.filter((call) => osloDay(new Date(call.completed_at)) === day.date)
    day.calls = grouped.length
    day.talk_seconds = measuredTotal(grouped)
  })
  result.hours.forEach((hour) => {
    const grouped = records.filter(
      (call) =>
        Number(
          new Intl.DateTimeFormat('en-GB', {
            hour: '2-digit',
            timeZone: 'Europe/Oslo',
            hourCycle: 'h23',
          }).format(new Date(call.completed_at)),
        ) === hour.hour,
    )
    hour.calls = grouped.length
    hour.talk_seconds = measuredTotal(grouped)
  })
  const answered = records.filter((call) => call.outcome !== 'no_answer').length
  let orderCount = 0,
    confirmedCount = 0,
    offset = 0
  // Read the shared memory store so newly created demo orders appear here as well.
  while (true) {
    const page = await commerceRequest<OrderPage>(
      projectId,
      true,
      `/orders?limit=100&offset=${offset}`,
    )
    for (const order of page.items.filter((order) => inPeriod(order.created_at))) {
      orderCount++
      if (['customer_confirmed', 'completed'].includes(order.status)) confirmedCount++
    }
    offset += page.items.length
    if (!page.items.length || offset >= page.total) break
  }
  result.totals = {
    ...result.totals,
    calls: records.length,
    talk_seconds: measuredTotal(records),
    measured_calls: records.filter((call) => call.talk_seconds != null).length,
    answered,
    sales: recordedSales.length,
    revenue_ore: recordedSales.reduce((sum, sale) => sum + sale.amount_ore, 0),
    orders: orderCount,
    confirmed_orders: confirmedCount,
    answer_rate: records.length ? Math.round((answered / records.length) * 1000) / 10 : null,
    sales_per_answer: answered ? Math.round((recordedSales.length / answered) * 1000) / 10 : null,
  }
  const reasons = new Map<string, number>()
  records
    .filter((c) => c.outcome === 'declined')
    .forEach((c) => {
      const code = c.decline_reason || 'unspecified'
      reasons.set(code, (reasons.get(code) || 0) + 1)
    })
  result.decline_reasons = Array.from(reasons, ([reason, count]) => ({ reason, count }))
  result.leaderboard = [result.totals]
  result.active_days = result.days.filter((day) => day.calls > 0).length
  return result
}

export function PersonalStatistics({
  projectId,
  role,
  demo,
  userId,
  demoSales,
  demoCalls,
}: {
  projectId: string
  role: string
  demo: boolean
  userId?: string
  onLead?: (id: string) => void
  demoSales?: Sale[]
  demoCalls?: Record<string, CallEntry[]>
}) {
  const [tab, setTab] = useState<'mine' | 'team'>('mine')
  const [period, setPeriod] = useState<'day' | 'week' | 'month'>('month')
  const [day, setDay] = useState(osloDay)
  const [data, setData] = useState<Statistics | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [sort, setSort] = useState<'confirmed_orders' | 'calls' | 'answered' | 'orders'>(
    'confirmed_orders',
  )
  const [descending, setDescending] = useState(true)
  const manager = ['leader', 'admin'].includes(role)
  const scope = manager ? tab : 'mine'
  const range = periodRange(day, period)
  useEffect(() => {
    const controller = new AbortController()
    setData(null)
    setLoading(true)
    setError('')
    if (demo) {
      loadDemoStatistics(projectId, range.start, range.end, scope === 'team', demoSales, demoCalls)
        .then((result) => {
          if (!controller.signal.aborted) setData(result)
        })
        .catch((e) => {
          if (!controller.signal.aborted) setError(e.message)
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false)
        })
      return () => controller.abort()
    }
    request<Statistics>(
      `/projects/${projectId}/activity-statistics?${new URLSearchParams({ ...range, scope })}`,
      { signal: controller.signal },
    )
      .then((result) => {
        if (!controller.signal.aborted) setData(result)
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [projectId, demo, range.start, range.end, scope, revision, demoSales, demoCalls])

  function move(step: number) {
    setDay(
      period === 'month' ? shiftMonth(day, step) : addDays(day, step * (period === 'week' ? 7 : 1)),
    )
  }
  function orderBy(column: typeof sort) {
    if (sort === column) setDescending(!descending)
    else {
      setSort(column)
      setDescending(true)
    }
  }
  const totals = data?.totals
  const rows = [...(data?.leaderboard || [])].sort(
    (a, b) => (a[sort] - b[sort]) * (descending ? -1 : 1) || a.name.localeCompare(b.name, 'nb'),
  )
  const sortedHeader = (id: typeof sort, label: string) => (
    <th scope="col" aria-sort={sort === id ? (descending ? 'descending' : 'ascending') : 'none'}>
      <button onClick={() => orderBy(id)}>
        {label}
        {sort === id && (
          <ArrowDown size={13} style={{ transform: descending ? undefined : 'rotate(180deg)' }} />
        )}
      </button>
    </th>
  )

  return (
    <section className="activity-workspace" aria-label="Statistikk">
      {data && (
        <section className="calculator-estimate" aria-label="Avslagsårsaker">
          <h3>Hvorfor får vi nei?</h3>
          {data.decline_reasons?.length ? (
            data.decline_reasons.map((row) => (
              <p key={row.reason}>
                {declineReasons[row.reason as keyof typeof declineReasons] || 'Ikke oppgitt'}:{' '}
                <strong>{row.count}</strong>
              </p>
            ))
          ) : (
            <p>Ingen avslagsårsaker registrert i perioden.</p>
          )}
        </section>
      )}
      <div className="activity-heading">
        <div>
          <span className="activity-eyebrow">RESULTATER OG UTVIKLING</span>
          <h2>Statistikk</h2>
          <p>Følg aktivitet, kundesvar og salg gjennom arbeidsdagen.</p>
        </div>
        <BarChart3 className="activity-heading-icon" size={26} />
      </div>
      <div className="activity-tabs activity-main-tabs" role="group" aria-label="Statistikkomfang">
        <button aria-pressed={scope === 'mine'} onClick={() => setTab('mine')}>
          Min statistikk
        </button>
        {manager && (
          <button aria-pressed={scope === 'team'} onClick={() => setTab('team')}>
            Ledertavle
          </button>
        )}
      </div>
      <div className="activity-toolbar">
        <span className="activity-scope-label">
          {scope === 'mine' ? 'Mine registreringer' : 'Hele prosjektet'}
        </span>
        <div className="activity-actions">
          <div className="activity-segment" role="group" aria-label="Statistikkperiode">
            {(['day', 'week', 'month'] as const).map((item) => (
              <button key={item} aria-pressed={period === item} onClick={() => setPeriod(item)}>
                {{ day: 'Dag', week: 'Uke', month: 'Måned' }[item]}
              </button>
            ))}
          </div>
          <div className="activity-date-controls">
            <button aria-label="Forrige statistikkperiode" onClick={() => move(-1)}>
              <ChevronLeft size={17} />
            </button>
            <label>
              <span className="sr-only">Dato i statistikkperioden</span>
              <input
                aria-label="Dato i statistikkperioden"
                type="date"
                value={day}
                onChange={(e) => e.target.value && setDay(e.target.value)}
              />
            </label>
            <button aria-label="Neste statistikkperiode" onClick={() => move(1)}>
              <ChevronRight size={17} />
            </button>
            <button
              aria-label="Oppdater statistikk"
              disabled={loading}
              onClick={() => setRevision((value) => value + 1)}
            >
              <RefreshCw size={16} />
            </button>
          </div>
        </div>
      </div>
      <p className="activity-period-caption">
        {dateLabel(range.start, { year: 'numeric' })}
        {range.start !== range.end && ` – ${dateLabel(range.end, { year: 'numeric' })}`} · Norsk tid
        {demo && ' · Fiktive eksempeldata'}
      </p>
      {error && (
        <div className="activity-error" role="alert">
          {error}
          <button onClick={() => setRevision((value) => value + 1)}>Prøv igjen</button>
        </div>
      )}
      {loading ? (
        <div className="activity-empty" role="status">
          Henter statistikk …
        </div>
      ) : (
        totals &&
        !error && (
          <>
            <div className="activity-kpis">
              <div>
                <span>Besvarte samtaler</span>
                <strong>{count(totals.answered)}</strong>
                <small>Registrerte samtaleutfall</small>
              </div>
              <div>
                <span>Ringeforsøk</span>
                <strong>{count(totals.calls)}</strong>
                <small>{count(totals.answered)} besvarte utfall</small>
              </div>
              <div>
                <span>Svarandel</span>
                <strong>{percentage(totals.answer_rate)}</strong>
                <small>Basert på registrerte utfall</small>
              </div>
              <div>
                <span>Samtaletid</span>
                <strong>{minutes(totals.talk_seconds)}</strong>
                <small>
                  Manuell måling · {totals.measured_calls || 0} av {totals.calls} samtaler
                </small>
              </div>
              <div>
                <span>Inngåtte avtaler</span>
                <strong>{count(totals.confirmed_orders)}</strong>
                <small>Av {count(totals.orders)} opprettede ordre</small>
              </div>
            </div>
            {scope === 'team' ? (
              <div className="activity-table-wrap">
                <table className="activity-table">
                  <caption className="sr-only">
                    Ledertavle for valgt periode. Sorter med kolonneoverskriftene.
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">#</th>
                      <th scope="col">Medarbeider</th>
                      {sortedHeader('confirmed_orders', 'Inngåtte avtaler')}
                      {sortedHeader('answered', 'Besvarte')}
                      {sortedHeader('calls', 'Ringeforsøk')}
                      <th scope="col">Svarandel</th>
                      {sortedHeader('orders', 'Ordre')}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row, index) => (
                      <tr
                        key={row.user_id}
                        className={
                          row.user_id === (demo ? 'demo-me' : userId) ? 'is-current-user' : ''
                        }
                      >
                        <td>{index + 1}</td>
                        <th scope="row">
                          {row.name}
                          {row.user_id === userId && <small>Deg</small>}
                        </th>
                        <td>{count(row.confirmed_orders)}</td>
                        <td>{count(row.answered)}</td>
                        <td>{count(row.calls)}</td>
                        <td>{percentage(row.answer_rate)}</td>
                        <td>{count(row.orders)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!rows.length && (
                  <p className="activity-empty">Ingen registrerte medarbeidere i perioden.</p>
                )}
              </div>
            ) : (
              <div className="activity-coaching">
                <article>
                  <span className="activity-eyebrow">
                    <TrendingUp size={15} /> AKTIVITETEN DIN
                  </span>
                  <h3>
                    {data.active_days} aktive {data.active_days === 1 ? 'dag' : 'dager'}
                  </h3>
                  <p>
                    {totals.calls
                      ? `Du har registrert ${count(totals.calls)} ringeforsøk og ${count(totals.answered)} besvarte utfall i perioden.`
                      : 'Ingen samtaleutfall er registrert i denne perioden. Start en ringeøkt for å bygge din egen oversikt.'}
                  </p>
                </article>
                <article>
                  <span className="activity-eyebrow">
                    <Phone size={15} /> NESTE FOKUS
                  </span>
                  <h3>Hold oppfølgingene ajour</h3>
                  <p>
                    Åpne Avtaler for å følge leveranser og frister. Bruk kalenderen til å planlegge
                    neste steg med kunden.
                  </p>
                </article>
                <article>
                  <span className="activity-eyebrow">
                    <BarChart3 size={15} /> DATAGRUNNLAG
                  </span>
                  <h3>Råd fra CRM-aktivitet</h3>
                  <p>
                    Rådene bygger på registreringene dine. Samtaleanalyse og eksempler fra opptak
                    blir tilgjengelig når en telefonitjeneste er koblet til.
                  </p>
                </article>
              </div>
            )}
            <details className="activity-data-details">
              <summary>Hvordan beregnes tallene?</summary>
              <dl className="activity-definitions">
                {Object.entries(data.definitions)
                  .filter(([key]) => !['sales', 'sales_per_answer'].includes(key))
                  .map(([key, text]) => (
                    <div key={key}>
                      <dt>
                        {(
                          {
                            calls: 'Ringeforsøk',
                            answered: 'Besvarte utfall',
                            sales: 'Salg',
                            sales_per_answer: 'Salg per besvarte utfall',
                            orders: 'Ordre',
                            talk_seconds: 'Samtaletid',
                          } as Record<string, string>
                        )[key] || key}
                      </dt>
                      <dd>{text}</dd>
                    </div>
                  ))}
              </dl>
              <p>
                Avtaler telles når de er kundebekreftet eller fullført. Kansellerte avtaler teller
                ikke. En ringetillatelse teller ikke som en gjennomført samtale.
              </p>
            </details>
            <footer className="activity-calendar-footer">
              Oppdatert{' '}
              {new Intl.DateTimeFormat('nb-NO', {
                timeStyle: 'short',
                timeZone: 'Europe/Oslo',
              }).format(new Date(data.generated_at))}{' '}
              · {scope === 'mine' ? 'Bare dine tall' : 'Prosjekttilgang for leder/administrator'}
            </footer>
          </>
        )
      )}
      <StatisticsCharts
        projectId={projectId}
        demo={demo}
        scope={scope}
        revision={revision}
        demoSales={demoSales}
        demoCalls={demoCalls}
      />
    </section>
  )
}
