// Ringekøarbeidsflate med tildeling, medlemskap, kontaktnavigasjon og samtaleutfall.
// Nettverkskall og demomodell leveres av lib/callQueues.ts.

import { request } from '@/lib/api'
import type { Peer } from '@/lib/competitors'
import { BusinessFacts } from './BusinessFacts'
import { customerMeetingsEnabled } from '@/lib/salesWorkflow'
import { LeadBrief } from './LeadBrief'
import { SiteRefresh } from './SiteRefresh'
import { CallDesk } from './commerce/CallDesk'
import { PhoneAvailability } from './PhoneAvailability'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CornerUpLeft,
  Flame,
  ListFilter,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Settings2,
  Snowflake,
  UserRound,
  UsersRound,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { CallHistory, type CallEntry } from '@/components/CallHistory'
import type { Lead, Project } from '@/lib/crmTypes'
import {
  categories,
  DemoQueues,
  projectQueues,
  type CallList,
  type CallResult,
  type Category,
  type Member,
  type NewList,
  type QueueLead,
} from '@/lib/callQueues'
import './callQueues.css'
import { DeclineReason, DeclineTiming } from './DeclineReason'
import { osloInputToIso } from './activity/dates'
import { FollowUpBanner } from './FollowUpBanner'
import type { FollowUpTask } from './FollowUps'
import type { ReactNode } from 'react'

const icons = { hot: Flame, cold: Snowflake, winback: RotateCcw }
const outcomes = {
  answered: 'Svar',
  no_answer: 'Ikke svar',
  callback: 'Ring tilbake',
  declined: 'Nei / avslag',
  meeting: 'Møte',
  sale: 'Salg',
}
const categoryDetails = {
  hot: 'Vist interesse',
  cold: 'Første kontakt',
  winback: 'Tidligere kunder og leads',
}

type Props = {
  onDemoProspect: (lead: Lead) => void
  renderDialogue: (lead: Lead) => ReactNode
  embedded?: boolean
  active?: boolean
  demoTasks?: FollowUpTask[]
  revision?: number
  onCustomerAction?: (lead: Lead, action: 'followup' | 'order' | 'history') => void
  project: Project
  leads: QueueLead[]
  demo: boolean
  onRefresh: () => Promise<void>
  onDisposition?: (lead: Lead, kind: 'sale' | 'meeting') => void
  dispositionOpen?: boolean
  demoHistory?: Record<string, CallEntry[]>
  onDemoCall?: (leadId: string, entry: CallEntry, callbackAt: string | null) => void
}
type Session = {
  list: CallList
  lead: Lead | null
  callId: string | null
  completed: number
  reserved: boolean
}
type Editor = { kind: 'create' } | { kind: 'manage'; list: CallList }
const getMemberName = (member: Member) => member.name?.trim() || member.id

function CategoryMark({ category }: { category: Category }) {
  const Icon = icons[category]
  return (
    <span className={`cq-mark cq-${category}`} aria-hidden="true">
      <Icon size={23} />
    </span>
  )
}

function CategoryTag({ category }: { category: Category }) {
  const Icon = icons[category]
  return (
    <span className={`cq-tag cq-${category}`}>
      <Icon size={14} aria-hidden="true" />
      {categories[category]}
    </span>
  )
}

// SEKSJON: Køarbeidsflaten og aktiv samtale. API/demo er adskilt i lib/callQueues.ts.
export function CallQueues({
  project,
  leads,
  demo,
  onRefresh,
  demoHistory,
  onDemoCall,
  onDisposition,
  dispositionOpen = false,
  embedded = false,
  active = true,
  demoTasks = [],
  revision = 0,
  onCustomerAction,
  renderDialogue,
  onDemoProspect,
}: Props) {
  const manager = ['admin', 'leader'].includes(project.role)
  const service = useMemo(() => projectQueues(project.id), [project.id])
  const [example] = useState(() => new DemoQueues(project))
  const [lists, setLists] = useState<CallList[]>([])
  const [team, setTeam] = useState<Member[]>([])
  const [filter, setFilter] = useState<Category | 'all'>('all')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  // A second tap can arrive before React renders the disabled button.
  const lock = useRef(false)
  const alive = useRef(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [editor, setEditor] = useState<Editor | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const currentList = useRef<string | undefined>(undefined)
  useEffect(() => {
    currentList.current = session?.list.id
  }, [session?.list.id])
  const [contacts, setContacts] = useState<QueueLead[]>([])
  const reviewId = session?.lead?.id
  const saveReview = useCallback(
    (enrichment: Lead['enrichment']) => {
      setSession((prev) =>
        prev && prev.lead && prev.lead.id === reviewId
          ? { ...prev, lead: { ...prev.lead, enrichment } }
          : prev,
      )
      setContacts((prev) => prev.map((row) => (row.id === reviewId ? { ...row, enrichment } : row)))
    },
    [reviewId],
  )
  const [disposition, setDisposition] = useState<{ lead: Lead; kind: 'meeting' | 'sale' } | null>(
    null,
  )
  const resume = useRef<Pick<Session, 'list' | 'completed'> | null>(null)
  const contactHeading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (session?.lead) contactHeading.current?.focus()
  }, [session?.lead?.id])
  const [discard, setDiscard] = useState(false)
  const [online, setOnline] = useState(navigator.onLine)
  const canWork = project.active && (demo || online)
  const load = useCallback(async () => {
    const [rows, members] = await Promise.all([
      demo ? example.snapshot() : service.lists(),
      !manager ? [] : demo ? example.team : service.team(),
    ])
    if (!alive.current) return
    setLists(rows)
    setTeam(
      members.filter((member) =>
        ['seller', 'booker', 'closer', 'leader', 'admin'].includes(member.role),
      ),
    )
  }, [demo, example, manager, service])
  useEffect(() => {
    alive.current = true
    let cancelled = false
    load()
      .catch((e) => {
        if (!cancelled) setError(e.message)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
      alive.current = false
    }
  }, [load])
  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  async function action(work: () => Promise<void>) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await work()
    } catch (e) {
      if (alive.current)
        setError(e instanceof Error ? e.message : 'Kunne ikke fullføre handlingen.')
    } finally {
      lock.current = false
      if (alive.current) setBusy(false)
    }
  }
  async function next(list: CallList, completed: number) {
    const members = demo
      ? leads.filter((lead) => example.membership.get(lead.id) === list.id)
      : await service.members(list.id)
    const lead = demo ? example.next(list.id, leads) : await service.next(list.id)
    if (alive.current) {
      setContacts(members)
      setSession({ list, lead, completed, callId: null, reserved: Boolean(lead) })
    }
  }
  // Browsing is read-only. Only the explicit call action authorizes a call.
  function browse(index: number) {
    if (!session || session.callId || !contacts[index]) return
    void action(async () => {
      if (session.lead && session.reserved && !demo) await service.release(session.lead.id)
      if (alive.current) setSession({ ...session, lead: contacts[index], reserved: false })
    })
  }
  const contactIndex = contacts.findIndex((lead) => lead.id === session?.lead?.id)
  useEffect(() => {
    if (dispositionOpen || !resume.current) return
    const pending = resume.current
    resume.current = null
    setSession({ ...pending, lead: null, callId: null, reserved: false })
    void action(() => next(pending.list, pending.completed))
  }, [dispositionOpen])

  function openDisposition() {
    if (!session || !disposition || !onDisposition || session.callId) return
    void action(async () => {
      if (session.lead && session.reserved && !demo) await service.release(session.lead.id)
      if (!alive.current) return
      resume.current = { list: session.list, completed: session.completed }
      setSession(null)
      setDisposition(null)
      onDisposition(disposition.lead, disposition.kind)
    })
  }
  function start(list: CallList) {
    setDisposition(null)
    setDiscard(false)
    void action(() => next(list, 0))
  }
  function authorize() {
    if (!session?.lead) return
    const lead = session.lead
    void action(async () => {
      const call = demo ? { id: crypto.randomUUID(), phone: '' } : await service.authorize(lead.id)
      if (!alive.current) return
      setDisposition(null)
      setSession((prev) =>
        prev?.lead?.id === lead.id ? { ...prev, callId: call.id, reserved: true } : prev,
      )
      if (!demo && /^\+[1-9]\d{7,14}$/.test(call.phone)) window.location.href = `tel:${call.phone}`
    })
  }
  function finish(result: CallResult) {
    if (!session?.callId || !session.lead) return
    const { lead, callId, completed, list } = session
    void action(async () => {
      if (demo) {
        const entry = example.finish(lead.id, result)
        onDemoCall?.(lead.id, entry, result.callback_at)
      } else await service.finish(callId, lead.id, result)
      if (!alive.current) return
      setDiscard(false)
      setSession({ list, lead: null, completed: completed + 1, callId: null, reserved: false })
      setMessage('Samtaleutfallet er lagret.')
      if (
        result.outcome === 'meeting' ||
        (result.outcome === 'sale' && project.role !== 'booker')
      ) {
        setDisposition({ lead, kind: result.outcome })
      }
      await next(list, completed + 1)
      await onRefresh()
    })
  }
  function closeSession(force = false) {
    if (!session || lock.current) return
    if (session.callId && !force) {
      setDiscard(true)
      return
    }
    void action(async () => {
      if (session.lead && session.reserved && !demo) {
        try {
          await service.release(session.lead.id)
        } catch {
          setMessage('Ringekøen er lukket. En eventuell reservasjon utløper automatisk.')
        }
      }
      setSession(null)
      setDiscard(false)
      setDisposition(null)
    })
  }
  function update(work: () => Promise<unknown> | void, notice: string) {
    void action(async () => {
      await work()
      setEditor(null)
      setMessage(notice)
      await load()
      if (!demo) await onRefresh()
    })
  }
  // Adding a prospect must never change the current reservation or start a call.
  async function addProspect(peer: Peer, phone: string, queue: boolean) {
    if (!session || !canWork || peer.record || (!demo && (!phone || !/^\d{9}$/.test(peer.org))))
      throw new Error('Kontroller telefonnummer og bedrift.')
    const list = session.list
    const values = {
      company: peer.company,
      kind: 'b2b' as const,
      industry: peer.industry,
      city: peer.city,
      source: 'Enhetsregisteret',
      org_number: peer.org,
      phone,
    }
    const path = '/projects/' + project.id
    if (!demo) {
      const checks = await Promise.all(
        [peer.org, phone].map((value) =>
          request<{ items: Lead[] }>(path + '/customers?search=' + encodeURIComponent(value)),
        ),
      )
      if (checks.some((result) => result.items.length))
        throw new Error('Mulig duplikat. Sjekk telefonnummer og organisasjonsnummer i kundelisten.')
    }
    const created: Lead = demo
      ? {
          ...values,
          id: crypto.randomUUID(),
          project_id: project.id,
          contact: '',
          phone: 'Kun demonstrasjon',
          status: 'new',
          blocked: false,
          summary: '',
          priority: 0,
          enrichment: { source: 'Eksempeldata' },
        }
      : await request<Lead>(path + '/leads', { method: 'POST', body: JSON.stringify(values) })
    if (demo) onDemoProspect(created)
    let message = 'Lagret i Kunder.'
    if (manager && queue && list.category === 'cold') {
      try {
        if (demo) example.move(list, [created])
        else await service.move(list.id, [created.id])
        if (alive.current && currentList.current === list.id) {
          setContacts((prev) => (prev.some((r) => r.id === created.id) ? prev : [...prev, created]))
          setLists((prev) =>
            prev.map((row) =>
              row.id === list.id ? { ...row, lead_count: row.lead_count + 1 } : row,
            ),
          )
        }
        message += ' Lagt i «' + list.name + '».'
      } catch {
        message += ' Kunne ikke legge til i ringelisten. Bruk Ringekøer.'
      }
    }
    if (!demo && alive.current)
      void onRefresh().catch(() => setError('Oppdater kundelisten for å se den nye bedriften.'))
    return peer.company + ' · ' + message
  }
  function create(input: NewList) {
    update(
      () => (demo ? example.create(input) : service.create(input)),
      'Ringelisten er opprettet.',
    )
  }
  const openedDefault = useRef(false)
  useEffect(() => {
    if (
      embedded &&
      active &&
      !loading &&
      lists.length &&
      !openedDefault.current &&
      !session &&
      !busy &&
      canWork
    ) {
      openedDefault.current = true
      start(lists.find((list) => list.lead_count > 0) || lists[0])
    }
  }, [embedded, active, loading, lists, session, busy, canWork])
  const SessionContainer = InlineSession
  // The customer view opens a session automatically; don't flash the queue directory
  // while its lists and first contact are still being fetched. Errors retain recovery controls.
  const preparingCustomer =
    embedded &&
    !session &&
    !error &&
    canWork &&
    (loading || (!openedDefault.current && lists.length > 0) || busy)
  const shown = lists.filter((list) => filter === 'all' || list.category === filter)
  const memberName = (id: string | null) =>
    !id
      ? 'Ikke tildelt'
      : !manager
        ? 'Tildelt deg'
        : team.find((member) => member.id === id)?.name || id
  const alerts = (
    <>
      {error && (
        <p role="alert" className="cq-alert">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="cq-message">
          {message}
        </p>
      )}
    </>
  )

  return (
    <section className="cq-shell" aria-label="Ringekøer">
      {preparingCustomer && (
        <p role="status" className="cq-empty">
          Henter neste kunde…
        </p>
      )}
      <div hidden={!!session || (embedded && preparingCustomer)}>
        <header className="cq-toolbar">
          <div className="cq-filters" aria-label="Filtrer ringelister">
            {(['all', 'hot', 'cold', 'winback'] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
              >
                {value === 'all' ? 'Alle lister' : categories[value]}
              </button>
            ))}
          </div>
          {manager && (
            <Button
              disabled={busy || !canWork}
              onClick={() => {
                setError('')
                setMessage('')
                setEditor({ kind: 'create' })
              }}
            >
              <Plus />
              Ny ringeliste
            </Button>
          )}
        </header>
        {!session && !editor && alerts}
        {!project.active && <p className="cq-alert">Prosjektet er satt på pause.</p>}
        {!online && !demo && (
          <p className="cq-alert">Du trenger nettforbindelse for å arbeide i ringekøen.</p>
        )}
        {loading ? (
          <p className="cq-empty">Henter ringelister…</p>
        ) : shown.length ? (
          <div className="cq-directory">
            {shown.map((list) => (
              <article key={list.id} className="cq-row">
                <CategoryMark category={list.category} />
                <div className="cq-title">
                  <CategoryTag category={list.category} />
                  <h2>{list.name}</h2>
                </div>
                <span className="cq-meta">
                  <UsersRound />
                  {list.lead_count} {list.lead_count === 1 ? 'kontakt' : 'kontakter'}
                </span>
                <span className="cq-meta">
                  <UserRound />
                  {memberName(list.assignee_id)}
                </span>
                <div className="cq-actions">
                  {manager && (
                    <Button
                      size="icon"
                      variant="outline"
                      aria-label={`Administrer ${list.name}`}
                      disabled={busy || !canWork}
                      onClick={() => {
                        setError('')
                        setMessage('')
                        setEditor({ kind: 'manage', list })
                      }}
                    >
                      <Settings2 />
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    disabled={busy || !canWork}
                    aria-label={`Åpne ${list.name}`}
                    onClick={() => start(list)}
                  >
                    Åpne liste
                    <ChevronRight />
                  </Button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="cq-empty">
            <ListFilter />
            <h2>{error ? 'Listene kunne ikke lastes' : 'Ingen ringelister å vise'}</h2>
            {error ? (
              <Button variant="outline" onClick={() => action(load)}>
                Prøv igjen
              </Button>
            ) : (
              <p>
                {filter !== 'all'
                  ? 'Velg en annen kategori.'
                  : manager
                    ? 'Opprett en liste og fordel kontakter til en selger.'
                    : 'Tildelte lister vises her.'}
              </p>
            )}
          </div>
        )}
      </div>
      {editor && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !busy) {
              setEditor(null)
              setError('')
            }
          }}
          title={editor.kind === 'create' ? 'Ny ringeliste' : editor.list.name}
          description={
            editor.kind === 'create'
              ? 'Velg kategori og hvem som skal arbeide med listen.'
              : 'Tildel listen eller flytt kontakter hit fra prosjektet.'
          }
        >
          {alerts}
          {editor.kind === 'create' ? (
            <CreateList team={team} busy={busy} onCreate={create} />
          ) : (
            <ManageList
              list={editor.list}
              lists={lists}
              team={team}
              leads={leads}
              busy={busy}
              membership={demo ? example.membership : undefined}
              searchProject={demo ? undefined : service.search}
              onAssign={(id) =>
                update(
                  () =>
                    demo ? example.assign(editor.list.id, id) : service.assign(editor.list.id, id),
                  'Tildelingen er lagret.',
                )
              }
              onMove={(ids) =>
                update(
                  () =>
                    demo
                      ? example.move(
                          editor.list,
                          leads.filter((lead) => ids.includes(lead.id)),
                        )
                      : service.move(editor.list.id, ids),
                  'Kontaktene er flyttet til listen.',
                )
              }
              onRemove={(ids) =>
                update(
                  () =>
                    demo
                      ? example.remove(editor.list.id, ids)
                      : service.remove(editor.list.id, ids),
                  'Kontaktene er tatt ut av listen. Historikken er beholdt.',
                )
              }
            />
          )}
        </Dialog>
      )}

      {session && (
        <SessionContainer
          open={active}
          onOpenChange={(open) => {
            if (!open) closeSession()
          }}
          title={session.list.name}
          description={`${categories[session.list.category]} · ${session.completed} ${session.completed === 1 ? 'fullført samtale' : 'fullførte samtaler'} i denne økten`}
        >
          <div className="cq-session">
            <button
              type="button"
              className="cq-back"
              disabled={busy}
              onClick={() => closeSession()}
            >
              <CornerUpLeft size={15} /> Tilbake til listene
            </button>
            {alerts}
            <div className="cq-browse" aria-label="Bla i listekontakter">
              <Button
                variant="outline"
                disabled={busy || !!session.callId || contactIndex <= 0}
                onClick={() => browse(contactIndex - 1)}
              >
                <ChevronLeft /> Forrige
              </Button>
              <span aria-live="polite">
                {contactIndex < 0
                  ? `${contacts.length} i listen`
                  : `${contactIndex + 1} av ${contacts.length}`}
              </span>
              <Button
                variant="outline"
                disabled={busy || !!session.callId || contactIndex >= contacts.length - 1}
                onClick={() => browse(contactIndex + 1)}
              >
                Neste <ChevronRight />
              </Button>
            </div>
            {session.callId && (
              <p className="cq-browse-help">Lagre samtaleutfallet før du blar videre.</p>
            )}
            {disposition && onDisposition && (
              <div className="cq-follow-on">
                <span>{disposition.lead.company}</span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy || !canWork}
                  onClick={openDisposition}
                >
                  {disposition.kind === 'meeting' ? 'Book møte' : 'Registrer avtale'}
                  <ArrowRight />
                </Button>
              </div>
            )}
            {discard && (
              <div className="cq-discard">
                <h3>Avslutte uten å lagre utfallet?</h3>
                <p>Notat og utfall fra denne samtalen blir forkastet.</p>
                <Button onClick={() => setDiscard(false)}>Fortsett samtalen</Button>{' '}
                <Button variant="outline" onClick={() => closeSession(true)}>
                  Forkast og avslutt
                </Button>
              </div>
            )}
            <div hidden={discard}>
              {session.lead ? (
                <SiteRefresh
                  key={project.id + ':' + session.lead.id}
                  lead={session.lead}
                  demo={demo}
                  enabled={active && canWork && !busy && project.role !== 'booker'}
                  automatic={!session.callId}
                  onResult={saveReview}
                >
                  <CallDesk
                    key={project.id + ':' + session.lead.id}
                    lead={session.lead}
                    projectId={project.id}
                    records={leads}
                    queueName={
                      manager && session.list.category === 'cold' ? session.list.name : undefined
                    }
                    addProspect={addProspect}
                    inspectCustomer={(customer) => onCustomerAction?.(customer, 'history')}
                    demo={demo}
                    disabled={busy || !canWork}
                    allowed={
                      project.role !== 'booker' &&
                      !session.lead.blocked &&
                      !session.lead.review_required
                    }
                    activeCall={!!session.callId}
                    profile={
                      <div className="cq-dossier">
                        <div className="cq-contact">
                          <span className="cq-monogram">{session.lead.company.slice(0, 1)}</span>
                          <div>
                            <h3 ref={contactHeading} tabIndex={-1}>
                              {session.lead.company}
                            </h3>
                            <p>
                              {session.lead.contact || 'Ingen kontaktperson'} ·{' '}
                              {session.lead.kind.toUpperCase()}
                            </p>
                          </div>
                        </div>
                        <FollowUpBanner
                          key={`followup:${session.lead.id}`}
                          projectId={project.id}
                          lead={session.lead}
                          demo={demo}
                          tasks={demoTasks}
                          revision={revision}
                        />
                        <LeadBrief
                          ringMode
                          lead={session.lead}
                          projectId={project.id}
                          demo={demo}
                        />
                        {session.lead.kind === 'b2b' && (
                          <BusinessFacts info={session.lead.enrichment || {}} compact />
                        )}
                        <CallHistory
                          key={session.lead.id}
                          projectId={project.id}
                          leadId={session.lead.id}
                          manager={manager}
                          demoEntries={
                            demo
                              ? demoHistory?.[session.lead.id] ||
                                example.history[session.lead.id] ||
                                []
                              : undefined
                          }
                        />
                      </div>
                    }
                    dialogue={
                      canWork && !session.lead.blocked && !session.lead.review_required
                        ? renderDialogue(session.lead)
                        : null
                    }
                    dial={
                      <div className="cq-dial-panel">
                        {!session.callId && onCustomerAction && (
                          <div className="customer-work-tabs">
                            <Button
                              variant="outline"
                              disabled={busy}
                              onClick={() => onCustomerAction(session.lead!, 'followup')}
                            >
                              Oppfølging
                            </Button>
                            {project.role !== 'booker' && (
                              <Button
                                variant="outline"
                                disabled={busy}
                                onClick={() => onCustomerAction(session.lead!, 'order')}
                              >
                                Legg inn bestilling
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              disabled={busy}
                              onClick={() => onCustomerAction(session.lead!, 'history')}
                            >
                              Kundenotater og historikk
                            </Button>
                          </div>
                        )}
                        {session.callId ? (
                          <OutcomeForm
                            key={session.callId}
                            busy={busy || !canWork}
                            onFinish={finish}
                          />
                        ) : (
                          <Button
                            disabled={
                              busy ||
                              !canWork ||
                              session.lead.blocked ||
                              session.lead.review_required ||
                              !session.lead.phone.trim() ||
                              ['sold', 'declined'].includes(session.lead.status) ||
                              (session.lead.status === 'callback' &&
                                Date.parse(session.lead.callback_at || '') > Date.now())
                            }
                            onClick={authorize}
                          >
                            <Phone />
                            {demo ? 'Simuler oppringing' : 'Ring kontakt'}
                          </Button>
                        )}
                      </div>
                    }
                  />
                </SiteRefresh>
              ) : (
                <div className="cq-empty">
                  <CircleCheck />
                  <h3>
                    {error ? 'Neste kontakt er ikke hentet' : 'Ingen kontakter klare til å ringes'}
                  </h3>
                  <p>Avtalte tilbakekallinger blir tilgjengelige når tidspunktet er nådd.</p>
                  <Button
                    variant="outline"
                    disabled={busy || !canWork}
                    onClick={() => action(() => next(session.list, session.completed))}
                  >
                    <RotateCcw />
                    Sjekk på nytt
                  </Button>
                </div>
              )}
            </div>
            {!discard && (
              <button
                type="button"
                className="cq-back"
                disabled={busy}
                onClick={() => closeSession()}
              >
                <CornerUpLeft size={15} /> Avslutt ringeøkten
              </button>
            )}
          </div>
        </SessionContainer>
      )}
    </section>
  )
}

// SEKSJON: Oppretting av kø med kategori og eventuell ansvarlig medarbeider.
function CreateList({
  team,
  busy,
  onCreate,
}: {
  team: Member[]
  busy: boolean
  onCreate: (input: NewList) => void
}) {
  const [category, setCategory] = useState<Category>('cold')
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const name = String(data.get('name')).trim()
    if (name) onCreate({ name, category, assignee_id: String(data.get('assignee')) || null })
  }
  return (
    <form className="cq-form" onSubmit={submit}>
      <label>
        Listenavn
        <input name="name" required maxLength={100} pattern=".*\S.*" autoFocus />
      </label>
      <fieldset>
        <legend>Kategori</legend>
        <div className="cq-category-options">
          {(Object.keys(categories) as Category[]).map((value) => (
            <label key={value}>
              <input
                type="radio"
                name="category"
                checked={category === value}
                onChange={() => setCategory(value)}
              />
              <CategoryTag category={value} />
              <small>{categoryDetails[value]}</small>
            </label>
          ))}
        </div>
      </fieldset>
      <label>
        Ansvarlig selger
        <select name="assignee">
          <option value="">Tildel senere</option>
          {team.map((member) => (
            <option key={member.id} value={member.id}>
              {getMemberName(member)}
            </option>
          ))}
        </select>
      </label>
      <Button type="submit" disabled={busy}>
        <Plus />
        Opprett liste
      </Button>
    </form>
  )
}

// SEKSJON: Tildeling og medlemskap. Søkeutvalg må skille i listen fra utenfor listen.
function ManageList({
  list,
  lists,
  team,
  leads,
  membership,
  searchProject,
  busy,
  onAssign,
  onMove,
  onRemove,
}: {
  list: CallList
  lists: CallList[]
  team: Member[]
  leads: QueueLead[]
  membership?: Map<string, string>
  busy: boolean
  searchProject?: (
    query: string,
    signal: AbortSignal,
    listId: string,
    scope: string,
  ) => Promise<QueueLead[]>
  onAssign: (id: string | null) => void
  onMove: (ids: string[]) => void
  onRemove: (ids: string[]) => void
}) {
  const [assignee, setAssignee] = useState(list.assignee_id || '')
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<QueueLead[]>([])
  const [scope, setScope] = useState<'all' | 'inside' | 'outside'>('all')
  const [matches, setMatches] = useState<QueueLead[]>([])
  const [searchError, setSearchError] = useState('')
  const [searching, setSearching] = useState(false)
  const term = search.trim()
  useEffect(() => {
    setSearchError('')
    if (!searchProject || (!term && scope === 'all')) {
      setSearching(false)
      return
    }
    const controller = new AbortController()
    setSearching(true)
    const timer = setTimeout(() => {
      searchProject(term, controller.signal, list.id, scope)
        .then((rows) => {
          if (!controller.signal.aborted) setMatches(rows)
        })
        .catch(() => {
          if (!controller.signal.aborted) setSearchError('Søket kunne ikke gjennomføres.')
        })
        .finally(() => {
          if (!controller.signal.aborted) setSearching(false)
        })
    }, 200)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [term, searchProject, list.id, scope])
  const listOf = (lead: QueueLead) => (membership ? membership.get(lead.id) : lead.call_list_id)
  const matchesSearch =
    searchProject && (term || scope !== 'all')
      ? matches
      : leads.filter((l) =>
          `${l.company} ${l.contact}`.toLowerCase().includes(search.trim().toLowerCase()),
        )
  const filtered = matchesSearch.filter(
    (lead) => scope === 'all' || (listOf(lead) === list.id) === (scope === 'inside'),
  )
  const inside = selected.filter((lead) => listOf(lead) === list.id).map((lead) => lead.id)
  const outside = selected.filter((lead) => listOf(lead) !== list.id).map((lead) => lead.id)
  return (
    <div className="cq-form">
      <form
        className="cq-assign"
        onSubmit={(e) => {
          e.preventDefault()
          onAssign(assignee || null)
        }}
      >
        <label>
          Ansvarlig selger
          <select value={assignee} onChange={(e) => setAssignee(e.target.value)}>
            <option value="">Ikke tildelt</option>
            {team.map((member) => (
              <option value={member.id} key={member.id}>
                {getMemberName(member)}
              </option>
            ))}
          </select>
        </label>
        <Button
          variant="outline"
          type="submit"
          disabled={busy || assignee === (list.assignee_id || '')}
        >
          Lagre tildeling
        </Button>
      </form>
      <fieldset>
        <legend>Kontakter i prosjektet</legend>
        <div className="cq-filters" aria-label="Listemedlemskap">
          {(
            [
              ['all', 'Alle'],
              ['inside', 'I denne listen'],
              ['outside', 'Utenfor listen'],
            ] as const
          ).map(([value, label]) => (
            <button
              type="button"
              key={value}
              aria-pressed={scope === value}
              onClick={() => {
                setScope(value)
                setSelected([])
              }}
              disabled={busy}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="cq-search">
          <Search size={16} />
          <input
            aria-label="Søk i prosjektkontakter"
            placeholder="Søk etter navn eller bedrift"
            value={search}
            maxLength={100}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        {searchError && (
          <p className="cq-alert" role="alert">
            {searchError}
          </p>
        )}
        <div className="cq-choices" aria-busy={searching}>
          {searching ? (
            <p>Søker…</p>
          ) : (
            !searchError &&
            filtered.map((lead) => {
              const source = listOf(lead),
                current = source === list.id
              return (
                <label key={lead.id}>
                  <input
                    type="checkbox"
                    checked={selected.some((row) => row.id === lead.id)}
                    disabled={busy}
                    onChange={(e) =>
                      setSelected(
                        e.target.checked
                          ? [...selected, lead]
                          : selected.filter((row) => row.id !== lead.id),
                      )
                    }
                  />
                  <span>
                    <strong>{lead.company}</strong>
                    <small>
                      {current
                        ? 'I denne listen'
                        : lists.find((row) => row.id === source)?.name || 'Uten ringeliste'}
                    </small>
                    <PhoneAvailability lead={lead} />
                  </span>
                </label>
              )
            })
          )}
          {!searching && !searchError && !filtered.length && <p>Ingen kontakter funnet.</p>}
          {!searching && !searchError && matchesSearch.length === 500 && (
            <p>De første 500 treffene vises. Avgrens søket for å finne flere kontakter.</p>
          )}
        </div>
      </fieldset>
      <div className="cq-membership-actions">
        {scope !== 'inside' && (
          <Button disabled={busy || outside.length === 0} onClick={() => onMove(outside)}>
            Flytt til listen ({outside.length})<ArrowRight />
          </Button>
        )}
        {scope !== 'outside' && (
          <Button
            variant="outline"
            disabled={busy || inside.length === 0}
            onClick={() => onRemove(inside)}
          >
            Ta ut av listen ({inside.length})
          </Button>
        )}
      </div>
    </div>
  )
}

// SEKSJON: Eksplisitt samtaleutfall. Å bla til neste kontakt er ikke et registrert utfall.
function OutcomeForm({
  busy,
  onFinish,
}: {
  busy: boolean
  onFinish: (result: CallResult) => void
}) {
  const [talkSeconds, setTalkSeconds] = useState<number | null>(null)
  const [timerStarted, setTimerStarted] = useState<number | null>(null)
  const [timerNow, setTimerNow] = useState(Date.now)
  useEffect(() => {
    if (timerStarted === null) return
    const interval = window.setInterval(() => setTimerNow(Date.now()), 1000)
    return () => window.clearInterval(interval)
  }, [timerStarted])
  const elapsed = Math.min(
    28800,
    (talkSeconds || 0) +
      (timerStarted === null ? 0 : Math.max(0, Math.floor((timerNow - timerStarted) / 1000))),
  )
  function toggleTimer() {
    if (timerStarted === null) {
      const now = Date.now()
      setTimerNow(now)
      setTimerStarted(now)
      setTalkSeconds((seconds) => seconds ?? 0)
    } else {
      setTalkSeconds(
        Math.min(
          28800,
          (talkSeconds || 0) + Math.max(0, Math.floor((Date.now() - timerStarted) / 1000)),
        ),
      )
      setTimerStarted(null)
    }
  }
  const [reason, setReason] = useState('')
  const [recycleTime, setRecycleTime] = useState('')
  const [outcome, setOutcome] = useState<keyof typeof outcomes | null>(null)
  const [note, setNote] = useState('')
  const [time, setTime] = useState('')
  const [error, setError] = useState('')
  function save(e: FormEvent) {
    e.preventDefault()
    if (!outcome) return
    if (timerStarted !== null) {
      setError('Stopp samtaletiden før du lagrer utfallet.')
      return
    }
    if (outcome === 'no_answer' && talkSeconds) {
      setError('Ikke svar kan ikke ha samtaletid. Nullstill målingen eller velg riktig utfall.')
      return
    }
    const input =
      outcome === 'callback'
        ? time
        : outcome === 'declined' && reason === 'timing'
          ? recycleTime
          : ''
    let callback: Date | null = null
    try {
      callback = input ? new Date(osloInputToIso(input)) : null
    } catch (e) {
      setError((e as Error).message)
      return
    }
    if (callback && !(callback.getTime() > Date.now())) {
      setError('Velg et fremtidig tidspunkt.')
      return
    }
    setError('')
    if (outcome === 'declined' && !reason) {
      setError('Velg avslagsårsak.')
      return
    }
    onFinish({
      outcome,
      note: note.trim(),
      callback_at: callback?.toISOString() || null,
      decline_reason: outcome === 'declined' ? reason : null,
      talk_seconds: talkSeconds,
    })
  }
  return (
    <form className="cq-form cq-result" onSubmit={save}>
      <fieldset>
        <legend>Samtaletid · manuell måling</legend>
        <p>Start når kunden svarer, og stopp når samtalen er ferdig.</p>
        <strong role="timer" aria-label="Målt samtaletid">
          {talkSeconds === null
            ? 'Ikke målt'
            : `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, '0')}`}
        </strong>
        <div className="customer-work-tabs">
          <Button
            type="button"
            variant="outline"
            disabled={busy || (timerStarted === null && elapsed >= 28800)}
            onClick={toggleTimer}
          >
            {timerStarted === null ? 'Start samtaletid' : 'Stopp samtaletid'}
          </Button>
          {talkSeconds !== null && timerStarted === null && (
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => setTalkSeconds(null)}
            >
              Nullstill måling
            </Button>
          )}
        </div>
      </fieldset>
      <fieldset>
        <legend>Samtaleutfall</legend>
        <div className="cq-outcomes">
          {(Object.keys(outcomes) as (keyof typeof outcomes)[])
            .filter((value) => customerMeetingsEnabled || value !== 'meeting')
            .map((value) => (
              <button
                type="button"
                key={value}
                aria-pressed={outcome === value}
                onClick={() => setOutcome(value)}
              >
                {value === outcome && <Check size={14} />}
                {outcomes[value]}
              </button>
            ))}
        </div>
      </fieldset>
      {(outcome === 'sale' || outcome === 'meeting') && (
        <p>
          {outcome === 'sale'
            ? 'Registrer avtalen med pris og kundens bekreftelse i neste steg.'
            : 'Møtet trenger også tidspunkt og closer.'}
        </p>
      )}
      {outcome === 'declined' && (
        <>
          <DeclineReason value={reason} onChange={setReason} />
          <DeclineTiming reason={reason} value={recycleTime} onChange={setRecycleTime} />
        </>
      )}
      {outcome === 'callback' && (
        <label>
          Tidspunkt for tilbakekalling
          <input
            type="datetime-local"
            value={time}
            required
            onChange={(e) => setTime(e.target.value)}
          />
        </label>
      )}
      <label>
        Samtalenotat
        <textarea
          rows={3}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={4000}
          placeholder="Hva avtalte dere?"
        />
      </label>
      {error && (
        <p role="alert" className="cq-alert">
          {error}
        </p>
      )}
      <Button type="submit" disabled={!outcome || busy}>
        Lagre og vis neste kontakt
        <ArrowRight />
      </Button>
    </form>
  )
}

// Samme kølogikk i kundearbeidsflaten, uten en ekstra modal over siden.
function InlineSession({
  open,
  title,
  description,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  children: ReactNode
}) {
  return (
    <section className="customer-next-card" hidden={!open}>
      <header>
        <h2>{title}</h2>
        <p>{description}</p>
      </header>
      {children}
    </section>
  )
}
