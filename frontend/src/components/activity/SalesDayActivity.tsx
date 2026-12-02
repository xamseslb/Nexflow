// Kompakte aktivitetstall og timefordeling på oversikten.
// Deler statistikkontrakt med PersonalStatistics.

import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react'
import { request } from '@/lib/api'
import { addDays, dateLabel, osloDay, periodRange, shiftMonth } from './dates'
import type { Sale } from '@/lib/crmTypes'
import type { CallEntry } from '@/components/CallHistory'
import { loadDemoStatistics, type Statistics } from './PersonalStatistics'
import './activity.css'

/** A personal snapshot for the overview; it shares the statistics endpoint and definitions. */
export function SalesDayActivity({
  projectId,
  demo,
  demoSales,
  demoCalls,
}: {
  projectId: string
  demo: boolean
  role?: string
  userId?: string
  demoSales?: Sale[]
  demoCalls?: Record<string, CallEntry[]>
}) {
  const [period, setPeriod] = useState<'day' | 'week' | 'month'>('day')
  const [day, setDay] = useState(osloDay)
  const [data, setData] = useState<Statistics | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [revision, setRevision] = useState(0)
  const range = periodRange(day, period)
  useEffect(() => {
    const controller = new AbortController()
    setData(null)
    setError('')
    setLoading(true)
    if (demo) {
      loadDemoStatistics(projectId, range.start, range.end, false, demoSales, demoCalls)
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
      `/projects/${projectId}/activity-statistics?${new URLSearchParams({ ...range, scope: 'mine' })}`,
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
  }, [projectId, demo, range.start, range.end, revision, demoSales, demoCalls])
  const max = Math.max(1, ...(data?.hours.map((hour) => hour.calls) || []))
  const move = (step: number) =>
    setDay(
      period === 'month' ? shiftMonth(day, step) : addDays(day, step * (period === 'week' ? 7 : 1)),
    )
  return (
    <section className="activity-workspace activity-sales-day" aria-label="Mine aktivitetstall">
      <div className="activity-toolbar">
        <div className="activity-segment" role="group" aria-label="Periode for aktivitetstall">
          {(['day', 'week', 'month'] as const).map((value) => (
            <button key={value} aria-pressed={period === value} onClick={() => setPeriod(value)}>
              {{ day: 'Dag', week: 'Uke', month: 'Måned' }[value]}
            </button>
          ))}
        </div>
        <div className="activity-date-controls">
          <button aria-label="Forrige aktivitetsperiode" onClick={() => move(-1)}>
            <ChevronLeft size={16} />
          </button>
          <span>
            {dateLabel(range.start)}
            {range.start !== range.end && ` – ${dateLabel(range.end)}`}
          </span>
          <button aria-label="Neste aktivitetsperiode" onClick={() => move(1)}>
            <ChevronRight size={16} />
          </button>
          <button
            disabled={loading}
            aria-label="Oppdater aktivitetstall"
            onClick={() => setRevision((value) => value + 1)}
          >
            <RefreshCw size={15} />
          </button>
        </div>
      </div>
      {loading && <p role="status">Henter aktivitet …</p>}
      {error && (
        <div className="activity-error" role="alert">
          {error}
          <button onClick={() => setRevision((value) => value + 1)}>Prøv igjen</button>
        </div>
      )}
      {data && (
        <>
          <div className="activity-kpis">
            <div>
              <span>Besvarte samtaler</span>
              <strong>{data.totals.answered}</strong>
              <small>Registrerte samtaleutfall</small>
            </div>
            <div>
              <span>Inngåtte avtaler</span>
              <strong>{data.totals.confirmed_orders}</strong>
              <small>Av {data.totals.orders} opprettede ordre</small>
            </div>
            <div>
              <span>Ringeforsøk</span>
              <strong>{data.totals.calls}</strong>
              <small>{data.totals.answered} besvarte utfall</small>
            </div>
            <div>
              <span>Svarandel</span>
              <strong>
                {data.totals.answer_rate === null
                  ? '—'
                  : `${data.totals.answer_rate.toLocaleString('nb-NO')} %`}
              </strong>
              <small>Fra CRM-registreringene</small>
            </div>
          </div>
          <details className="activity-data-details activity-hourly-details">
            <summary>
              Ringeaktivitet gjennom dagen{' '}
              <span>Time for time · Oslo{demo ? ' · Fiktivt eksempel' : ''}</span>
            </summary>
            <div
              className="activity-chart"
              role="img"
              aria-label={`${data.totals.calls} registrerte ringeforsøk, fordelt på klokkeslett i Oslo. Detaljer i tabellen under.`}
            >
              {data.hours.map((row) => (
                <div
                  key={row.hour}
                  className="activity-bar-column"
                  title={`${row.hour}:00: ${row.calls} ringeforsøk`}
                >
                  <div className="activity-bar-track">
                    <i style={{ height: `${(row.calls / max) * 100}%` }} />
                  </div>
                  <span>{row.hour % 3 === 0 ? `${row.hour}:00` : ''}</span>
                </div>
              ))}
            </div>
            <details>
              <summary>Vis timetall</summary>
              <div className="activity-table-wrap">
                <table className="activity-table">
                  <thead>
                    <tr>
                      <th scope="col">Klokkeslett</th>
                      <th scope="col">Ringeforsøk</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.hours.map((row) => (
                      <tr key={row.hour}>
                        <td>{row.hour}:00</td>
                        <td>{row.calls}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </details>
        </>
      )}
    </section>
  )
}
