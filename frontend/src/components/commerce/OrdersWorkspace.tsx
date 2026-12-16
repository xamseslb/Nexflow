// Arbeidsområdet Avtaler: søk, filtrering, eksport og åpning av detaljer.
// Bruker Order-kontrakten internt selv om menyen heter Avtaler.

import { useEffect, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Download,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import {
  billingLabels,
  commerceDate,
  commerceMoney,
  orderNumber,
  orderOverdue,
  orderStatusLabels,
  useCommerce,
  type BillingInterval,
  type CommerceProps,
  type Order,
  type OrderPage,
} from '@/lib/commerce'
import { CommerceEmpty, CommerceError, CommerceLoading, OrderBadge, operatorRoles } from './shared'
import { ServiceCalculator } from './ServiceCalculator'
import type { Lead } from '@/lib/crmTypes'
import { AgreementForm } from './AgreementForm'
import { OrderDetail } from './OrderDetail'
import './commerce.css'

const columnNames = {
  status: 'Status',
  created: 'Opprettet',
  confirmed: 'Kundens bekreftelse',
  due: 'Oppfølging',
  amount: 'Beløp',
  phone: 'Telefon',
}
type Column = keyof typeof columnNames
type Sort = 'created_at' | 'number' | 'customer' | 'due_at'

export function OrdersWorkspace(
  props: CommerceProps & {
    initialLead?: Lead | null
    onCalculatorClosed?: () => void
    onManageServices?: () => void
    initialOrderId?: string | null
    onDetailClosed?: () => void
  },
) {
  const { projectId, demo, role } = props
  const [revision, setRevision] = useState(0)
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(0)
  const [sort, setSort] = useState<Sort>('created_at')
  const [direction, setDirection] = useState<'asc' | 'desc'>('desc')
  const [columns, setColumns] = useState<Column[]>([
    'status',
    'created',
    'confirmed',
    'due',
    'amount',
    'phone',
  ])
  const [selected, setSelected] = useState<string[]>([])
  const [calculator, setCalculator] = useState(Boolean(props.initialLead))
  useEffect(() => {
    if (props.initialLead) setCalculator(true)
  }, [props.initialLead])
  const [agreement, setAgreement] = useState(false)
  const [detailId, setDetailId] = useState<string | null>(props.initialOrderId || null)
  useEffect(() => {
    if (props.initialOrderId) setDetailId(props.initialOrderId)
  }, [props.initialOrderId])
  useEffect(() => {
    if (query === search) return
    const timer = window.setTimeout(() => {
      setSearch(query)
      setPage(0)
    }, 250)
    return () => clearTimeout(timer)
  }, [query, search])
  const params = new URLSearchParams({
    search,
    status,
    limit: '50',
    offset: String(page * 50),
    sort,
    direction,
  })
  const result = useCommerce<OrderPage>(projectId, demo, '/orders?' + params, revision)
  const rows = result.data?.items || []
  const summary = result.data?.summary
  const summaryTotal = summary
    ? summary.draft +
      summary.offered +
      summary.customer_confirmed +
      summary.completed +
      summary.cancelled
    : undefined
  useEffect(() => setSelected([]), [page, status, search, sort, direction, projectId])
  function sortBy(value: Sort) {
    if (sort === value) setDirection((current) => (current === 'asc' ? 'desc' : 'asc'))
    else {
      setSort(value)
      setDirection(value === 'customer' || value === 'due_at' ? 'asc' : 'desc')
    }
    setPage(0)
  }
  function updated() {
    setRevision((v) => v + 1)
    setSelected([])
    props.onAgreementChanged?.()
  }
  const sortable = (key: Sort, label: string) => (
    <button onClick={() => sortBy(key)}>
      {label}
      {sort === key && (direction === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
    </button>
  )
  const customerLink = props.onLead
    ? (id: string) => {
        setDetailId(null)
        props.onDetailClosed?.()
        props.onLead?.(id)
      }
    : undefined

  if (calculator)
    return (
      <section className="commerce-workspace">
        <Button
          variant="ghost"
          onClick={() => {
            setCalculator(false)
            props.onCalculatorClosed?.()
          }}
        >
          ← Tilbake til avtaler
        </Button>
        <ServiceCalculator
          key={props.initialLead?.id || 'new'}
          projectId={projectId}
          demo={demo}
          leads={
            props.initialLead
              ? [props.initialLead, ...props.leads.filter((l) => l.id !== props.initialLead!.id)]
              : props.leads
          }
          initialLeadId={props.initialLead?.id}
          onManage={props.onManageServices}
          onSaved={(order) => {
            setCalculator(false)
            props.onCalculatorClosed?.()
            updated()
            setDetailId(order.id)
          }}
        />
      </section>
    )
  return (
    <section className="commerce-workspace crm-commerce crm-orders" aria-label="Ordrearbeidsflate">
      <div className="commerce-heading">
        <div>
          <h2>{['leader', 'admin'].includes(role) ? 'Prosjektets avtaler' : 'Mine avtaler'}</h2>
          <p>Registrer kunden dere har landet, avtalt nettside og pris.</p>
        </div>
        <div className="commerce-actions">
          {operatorRoles.includes(role) && (
            <Button onClick={() => setCalculator(true)}>
              <Plus />
              Ny bestilling
            </Button>
          )}
          <Button variant="ghost" size="icon" aria-label="Oppdater ordre" onClick={updated}>
            <RefreshCw />
          </Button>
          {operatorRoles.includes(role) && (
            <Button onClick={() => setAgreement(true)}>
              <Plus />
              Registrer avtale
            </Button>
          )}
        </div>
      </div>
      <div className="commerce-metrics" aria-label="Oppsummering av ordre">
        <Metric
          title="Registrerte avtaler"
          value={summaryTotal}
          note={search ? 'Søkeresultatet' : 'Alle tilgjengelige ordre'}
        />
        <Metric
          title="Inngåtte avtaler"
          value={summary ? summary.customer_confirmed + summary.completed : undefined}
          note="Inkludert fullførte"
        />
        <Metric title="Fullførte" value={summary?.completed} note="Leveransen er ferdig" />
        <Metric
          title="Forfalt oppfølging"
          value={summary?.overdue}
          note="Åpne ordre med utløpt frist"
        />
      </div>
      <div className="commerce-toolbar">
        <select
          aria-label="Ordrestatus"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value)
            setPage(0)
          }}
        >
          <option value="">Alle statuser</option>
          {Object.entries(orderStatusLabels).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
        <label className="commerce-search">
          <Search />
          <input
            aria-label="Søk etter kunde eller ordre"
            placeholder="Søk kunde, telefon eller ordrenummer …"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        {selected.length > 0 && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => exportOrders(rows.filter((row) => selected.includes(row.id)))}
          >
            <Download />
            Eksporter {selected.length} valgte
          </Button>
        )}
        <details className="commerce-columns">
          <summary>
            <Columns3 size={15} />
            Kolonner {columns.length + 2}/8
          </summary>
          <div>
            {Object.entries(columnNames).map(([key, label]) => (
              <label key={key}>
                <input
                  type="checkbox"
                  checked={columns.includes(key as Column)}
                  onChange={(e) =>
                    setColumns((old) =>
                      e.target.checked ? [...old, key as Column] : old.filter((c) => c !== key),
                    )
                  }
                />
                {label}
              </label>
            ))}
          </div>
        </details>
      </div>
      {result.error ? (
        <CommerceError message={result.error} retry={updated} />
      ) : !result.data ? (
        <CommerceLoading />
      ) : !rows.length ? (
        <CommerceEmpty
          title={status || search ? 'Ingen avtaler i dette utvalget' : 'Ingen avtaler ennå'}
        >
          {status || search
            ? 'Endre søket eller velg en annen status.'
            : 'Velg «Registrer avtale» når kunden har takket ja til nettsiden. Du trenger ingen produkter.'}
        </CommerceEmpty>
      ) : (
        <>
          <div className="commerce-table-wrap">
            <table className="commerce-table">
              <caption className="sr-only">Ordre med kunde, status og oppfølging</caption>
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      aria-label="Velg alle ordre på denne siden"
                      checked={rows.length > 0 && rows.every((row) => selected.includes(row.id))}
                      onChange={(e) =>
                        setSelected(e.target.checked ? rows.map((row) => row.id) : [])
                      }
                    />
                  </th>
                  <th
                    aria-sort={
                      sort === 'number'
                        ? direction === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : 'none'
                    }
                  >
                    {sortable('number', 'Ordre')}
                  </th>
                  <th
                    aria-sort={
                      sort === 'customer'
                        ? direction === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : 'none'
                    }
                  >
                    {sortable('customer', 'Kunde')}
                  </th>
                  {columns.includes('status') && <th>Status</th>}
                  {columns.includes('created') && (
                    <th
                      aria-sort={
                        sort === 'created_at'
                          ? direction === 'asc'
                            ? 'ascending'
                            : 'descending'
                          : 'none'
                      }
                    >
                      {sortable('created_at', 'Opprettet')}
                    </th>
                  )}
                  {columns.includes('confirmed') && <th>Kundens bekreftelse</th>}
                  {columns.includes('due') && (
                    <th
                      aria-sort={
                        sort === 'due_at'
                          ? direction === 'asc'
                            ? 'ascending'
                            : 'descending'
                          : 'none'
                      }
                    >
                      {sortable('due_at', 'Oppfølging')}
                    </th>
                  )}
                  {columns.includes('amount') && <th className="commerce-number">Beløp</th>}
                  {columns.includes('phone') && <th>Telefon</th>}
                  <th>
                    <span className="sr-only">Detaljer</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((order) => (
                  <tr key={order.id} data-selected={selected.includes(order.id)}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Velg ordre ${orderNumber(order)}`}
                        checked={selected.includes(order.id)}
                        onChange={(e) =>
                          setSelected((old) =>
                            e.target.checked
                              ? [...old, order.id]
                              : old.filter((id) => id !== order.id),
                          )
                        }
                      />
                    </td>
                    <td>
                      <button className="commerce-link" onClick={() => setDetailId(order.id)}>
                        {orderNumber(order)}
                      </button>
                    </td>
                    <td>
                      <button className="commerce-link" onClick={() => setDetailId(order.id)}>
                        {order.customer.company}
                      </button>
                      <small>{order.customer.contact || 'Ingen kontaktperson'}</small>
                    </td>
                    {columns.includes('status') && (
                      <td>
                        <OrderBadge status={order.status} />
                        {orderOverdue(order) && (
                          <small className="commerce-overdue">Oppfølging er forfalt</small>
                        )}
                      </td>
                    )}
                    {columns.includes('created') && <td>{commerceDate(order.created_at)}</td>}
                    {columns.includes('confirmed') && <td>{commerceDate(order.confirmed_at)}</td>}
                    {columns.includes('due') && (
                      <td className={orderOverdue(order) ? 'commerce-overdue' : undefined}>
                        {order.due_at ? commerceDate(order.due_at) : '—'}
                      </td>
                    )}
                    {columns.includes('amount') && (
                      <td className="commerce-number">
                        {(Object.keys(billingLabels) as BillingInterval[])
                          .filter((interval) => order.totals[interval] > 0)
                          .map((interval) => (
                            <div key={interval}>
                              {commerceMoney(order.totals[interval])}
                              <small>{billingLabels[interval]}</small>
                            </div>
                          ))}
                      </td>
                    )}
                    {columns.includes('phone') && <td>{order.customer.phone || '—'}</td>}
                    <td>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Åpne ordre ${orderNumber(order)}`}
                        onClick={() => setDetailId(order.id)}
                      >
                        <ChevronRight />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="commerce-pagination">
            <span>
              {page * 50 + 1}–{Math.min((page + 1) * 50, result.data.total)} av {result.data.total}{' '}
              ordre
            </span>
            <div>
              <Button
                variant="outline"
                size="icon"
                disabled={page === 0}
                aria-label="Forrige side med ordre"
                onClick={() => setPage((v) => v - 1)}
              >
                <ChevronLeft />
              </Button>
              <Button
                variant="outline"
                size="icon"
                disabled={(page + 1) * 50 >= result.data.total}
                aria-label="Neste side med ordre"
                onClick={() => setPage((v) => v + 1)}
              >
                <ChevronRight />
              </Button>
            </div>
          </div>
        </>
      )}
      <Dialog
        open={agreement}
        onOpenChange={setAgreement}
        title="Registrer avtale"
        description="Kunden har takket ja. Registrer hva dere har avtalt og prisen."
      >
        <AgreementForm
          {...props}
          onSaved={(order) => {
            setAgreement(false)
            setDetailId(order.id)
            updated()
          }}
        />
      </Dialog>
      <Dialog
        open={!!detailId}
        onOpenChange={(open) => {
          if (!open) {
            setDetailId(null)
            props.onDetailClosed?.()
          }
        }}
        title="Ordredetaljer"
        description="Avtalt leveranse, pris, kundebekreftelse og oppfølging."
      >
        {detailId && (
          <OrderDetail
            key={detailId}
            {...props}
            onLead={customerLink}
            orderId={detailId}
            onChanged={updated}
          />
        )}
      </Dialog>
    </section>
  )
}
function Metric({ title, value, note }: { title: string; value?: number; note: string }) {
  return (
    <div className="commerce-metric">
      <span>{title}</span>
      <strong>{value === undefined ? '—' : value.toLocaleString('nb-NO')}</strong>
      <small>{note}</small>
    </div>
  )
}

function exportOrders(orders: Order[]) {
  // Prefix spreadsheet formulas before quoting: exported customer names are untrusted input.
  const cell = (value: unknown) =>
    '"' +
    String(value ?? '')
      .replace(/^[=+@\-\t\r]/, (prefix) => "'" + prefix)
      .replaceAll('"', '""') +
    '"'
  const records = [
    [
      'Ordre',
      'Kunde',
      'Status',
      'Telefon',
      'Oppfølging',
      'Engangsbeløp NOK',
      'Per måned NOK',
      'Per år NOK',
    ],
    ...orders.map((order) => [
      orderNumber(order),
      order.customer.company,
      orderStatusLabels[order.status],
      order.customer.phone,
      order.due_at || '',
      order.totals.one_time / 100,
      order.totals.monthly / 100,
      order.totals.yearly / 100,
    ]),
  ]
  const url = URL.createObjectURL(
    new Blob(['\uFEFF' + records.map((row) => row.map(cell).join(';')).join('\r\n')], {
      type: 'text/csv;charset=utf-8',
    }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = 'nexflow-ordre.csv'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
