import { osloInputToIso } from '@/components/activity/dates'
import { SpecialistInbox } from '@/components/SpecialistWork'
// Arbeidsflatens samlingspunkt: sesjon, aktivt prosjekt, navigasjon og delte dialoger.
// Funksjonsvisninger ligger i components/; kontrakter og API-adaptere ligger i lib/.
// Søk etter SEKSJON i filen for å finne tilstand, effekter, handlinger og visning.

import { ProductCatalog } from '@/components/commerce/ProductCatalog'
import { WorkdayAgenda } from '@/components/WorkdayAgenda'
import { TeamMeetings } from '@/components/TeamMeetings'
import { FollowUpBanner } from '@/components/FollowUpBanner'
import { DeclineReason, DeclineTiming } from '@/components/DeclineReason'
import { AgreementForm } from '@/components/commerce/AgreementForm'
import { RegistrationDialogs, type WorkspaceDialog } from '@/components/RegistrationDialogs'
import { loadProjectRecords } from '@/lib/projectRecords'
import { navigation, descriptions, type View } from '@/lib/navigation'
import { useAppearance } from '@/lib/useAppearance'
import { WorkspaceSettings } from '@/components/WorkspaceSettings'
import { CustomerMap } from '@/components/CustomerMap'
import { DayFollowUp } from '@/components/DayFollowUp'
import { resetCommerceDemo, syncDemoAgreementLeads } from '@/lib/commerce'
import { LeadListPanel } from '@/components/LeadListPanel'
import { Badge, labels } from '@/components/StatusBadge'
import { WorkspaceTour } from '@/components/WorkspaceTour'
import { BusinessFacts } from '@/components/BusinessFacts'
import { CustomerDialogue, type CustomerNote } from '@/components/CustomerDialogue'
import { CustomerOrders } from '@/components/commerce/CustomerOrders'
import { LeadBrief } from '@/components/LeadBrief'
import { Fragment, Suspense, lazy, useEffect, useRef, useState, type FormEvent } from 'react'
import { customerMeetingsEnabled } from '@/lib/salesWorkflow'
import {
  ArrowDownToLine,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  CircleHelp,
  Clock3,
  Loader2,
  LogOut,
  Menu,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  Wallet,
  X,
  BriefcaseBusiness,
  RefreshCw,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  Moon,
  MessagesSquare,
  History,
} from 'lucide-react'
import { CallQueues } from '@/components/CallQueues'
import { CustomerWorkspace, type CustomerTarget } from '@/components/CustomerWorkspace'
import { SalesPortfolio } from '@/components/SalesPortfolio'
import { SaleDocuments } from '@/components/SaleDocuments'
import { ProjectSettings } from '@/components/ProjectSettings'
import { CompanyDiscovery } from '@/components/CompanyDiscovery'
import { ProjectAccess } from '@/components/ProjectAccess'
import { CallHistory, type CallEntry } from '@/components/CallHistory'
import { ConsoleOverview } from '@/components/ConsoleOverview'
import { Reports } from '@/components/Reports'
import { FollowUps, LeadActivity, type FollowUpTask } from '@/components/FollowUps'
import { MeetingActions, meetingOutcomeLabel } from '@/components/MeetingActions'
import { Login } from '@/components/Login'
import { PasswordSetup } from '@/components/PasswordSetup'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { money, cn } from '@/lib/utils'
import { apiUrl, request, supabase, passwordLink } from '@/lib/api'
import { demoProjects, demoLeads, demoSales, initialMeetings } from '@/demo/workspace'
import type { Project, Lead, Sale, Meeting } from '@/lib/crmTypes'

// The operational modules load on demand; the initial calling workspace stays small.
const OrdersWorkspace = lazy(() =>
  import('@/components/commerce/OrdersWorkspace').then((m) => ({ default: m.OrdersWorkspace })),
)
const ActivityCalendar = lazy(() =>
  import('@/components/activity/ActivityCalendar').then((m) => ({ default: m.ActivityCalendar })),
)
const PersonalStatistics = lazy(() =>
  import('@/components/activity/PersonalStatistics').then((m) => ({
    default: m.PersonalStatistics,
  })),
)
const SalesDayActivity = lazy(() =>
  import('@/components/activity/SalesDayActivity').then((m) => ({ default: m.SalesDayActivity })),
)

function dateLabel(value: string) {
  return new Intl.DateTimeFormat('nb-NO', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

export default function App() {
  // SEKSJON: Sesjon, navigasjon og delt tilstand. Hooks beholder fast rekkefølge.
  const [demo, setDemo] = useState(import.meta.env.VITE_DEMO_MODE === 'true')
  const [userId, setUserId] = useState('')
  const [settingPassword, setSettingPassword] = useState(passwordLink)
  const authenticated = Boolean(userId)
  const tourOwner = demo ? 'demo' : userId
  const appearance = useAppearance(tourOwner)
  const [navCollapsed, setNavCollapsed] = useState(false)
  const [tourRun, setTourRun] = useState({ owner: '', count: 0, full: true })
  const [restoringSession, setRestoringSession] = useState(Boolean(supabase))
  const navRef = useRef<HTMLElement>(null)
  const menuRef = useRef<HTMLButtonElement>(null)
  const [view, setView] = useState<View>('overview')
  const [customerTab, setCustomerTab] = useState<'next' | 'list'>('next')
  const [calculatorLead, setCalculatorLead] = useState<Lead | null>(null)
  const [followUpTarget, setFollowUpTarget] = useState('')
  const [declining, setDeclining] = useState(false)
  const [declineReason, setDeclineReason] = useState('')
  const [recycleTime, setRecycleTime] = useState('')
  const [demoNotes, setDemoNotes] = useState<Record<string, CustomerNote[]>>({})
  const [dialogueVersion, setDialogueVersion] = useState(0)
  const dialogueChanged = () => setDialogueVersion((v) => v + 1)
  const [demoTasks, setDemoTasks] = useState<FollowUpTask[]>([])
  const [customerTarget, setCustomerTarget] = useState<CustomerTarget | null>(null)
  const [orderTarget, setOrderTarget] = useState<{ project: string; id: string } | null>(null)
  function openOrder(id: string) {
    setOrderTarget({ project: projectId, id })
    setView('orders')
  }
  const [reportTab, setReportTab] = useState<'portfolio' | 'analysis'>('portfolio')
  const [reportOrigin, setReportOrigin] = useState('')
  const [meetingFocus, setMeetingFocus] = useState('')
  function openCustomer(project: string, lead: string, sales = false) {
    setReportOrigin(view === 'reports' ? projectId : '')
    setCustomerTab('list')
    setCustomerTarget({ project, lead, sales })
    setProjectId(project)
    setOpenedWorkspaces((prev) => ({ ...prev, customers: project }))
    setView('customers')
  }
  // SEKSJON: Prosjektdata og åpne kundekort. activeProject avviser svar fra et gammelt prosjekt.
  const [openedWorkspaces, setOpenedWorkspaces] = useState({ queues: '', customers: '' })
  const [projects, setProjects] = useState<Project[]>([])
  const [projectId, setProjectId] = useState('')
  const activeProject = useRef(projectId)
  activeProject.current = projectId
  const [leads, setLeads] = useState<Lead[]>([])
  const [sales, setSales] = useState<Sale[]>([])
  const [meetings, setMeetings] = useState<Meeting[]>([])
  const [closers, setClosers] = useState<{ id: string; name: string }[]>([])
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  function openLeadList(nextFilter = 'all') {
    setSearch('')
    setFilter(nextFilter)
    setView('leads')
  }
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [view])
  const [leadLayout, setLeadLayout] = useState<'board' | 'list'>('board')
  const [selected, setSelected] = useState<Lead | null>(null)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(false)
  const [refreshCount, setRefreshCount] = useState(0)
  const [projectAttempt, setProjectAttempt] = useState(0)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const returnToLead = useRef(true)
  const [pickQuery, setPickQuery] = useState('')
  const [modal, setModal] = useState<WorkspaceDialog>(null)
  const [call, setCall] = useState<{ id: string; phone: string } | null>(null)
  const [sidebar, setSidebar] = useState(false)
  const [online, setOnline] = useState(navigator.onLine)
  const [eligibility, setEligibility] = useState<{ allowed: boolean; reason: string } | null>(null)
  const [callNote, setCallNote] = useState('')
  const [demoHistory, setDemoHistory] = useState<Record<string, CallEntry[]>>({})
  const [callbackTime, setCallbackTime] = useState('')

  // SEKSJON: Sesjons- og nettlesereffekter. Abonnementer/listenere ryddes ved avmontering.
  useEffect(() => {
    if (!supabase) return
    let active = true
    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) return
        setUserId(data.session?.user.id || '')
        if (error) setError('Kunne ikke hente innloggingen. Prøv å logge inn på nytt.')
      })
      .catch(() => active && setError('Kunne ikke hente innloggingen. Prøv igjen.'))
      .finally(() => active && setRestoringSession(false))
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      setUserId(session?.user.id || '')
      if (event === 'PASSWORD_RECOVERY') {
        setSettingPassword(true)
        setDemo(false)
      }
    })
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [])
  useEffect(() => {
    if (!authenticated && !demo) {
      setProjectId('')
      setProjects([])
      setLeads([])
      setSales([])
      setMeetings([])
      setSelected(null)
      setModal(null)
    }
  }, [authenticated, demo])
  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  useEffect(() => {
    if (notice) {
      const timer = setTimeout(() => setNotice(''), 5000)
      return () => clearTimeout(timer)
    }
  }, [notice])
  useEffect(() => {
    let cancelled = false
    if (demo) {
      setProjects(demoProjects)
      setProjectId(demoProjects[0].id)
      return
    }
    if (!authenticated) return
    setLoading(true)
    request<Project[]>('/projects')
      .then((data) => {
        if (!cancelled) {
          setProjects(data)
          setProjectId(data[0]?.id || '')
        }
      })
      .catch((e) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [demo, authenticated, projectAttempt])

  useEffect(() => {
    if (!sidebar) return
    const nav = navRef.current
    nav?.querySelector<HTMLButtonElement>('[aria-current="page"]')?.focus()
    const media = window.matchMedia('(min-width:1121px)')
    const resize = () => {
      if (media.matches) setSidebar(false)
    }
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSidebar(false)
      if (event.key !== 'Tab' || !nav) return
      const buttons = nav.querySelectorAll<HTMLButtonElement>('button')
      const first = buttons[0],
        last = buttons[buttons.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last?.focus()
      }
      if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first?.focus()
      }
    }
    document.addEventListener('keydown', handleKey)
    media.addEventListener('change', resize)
    return () => {
      document.removeEventListener('keydown', handleKey)
      media.removeEventListener('change', resize)
      menuRef.current?.focus({ preventScroll: true })
    }
  }, [sidebar])

  // SEKSJON: Lasting ved prosjekt- og kundevalg. Nullstill før nye data hentes.
  useEffect(() => {
    let cancelled = false
    // A project switch clears the old selection immediately. Ignore late responses from the previous project.
    setOpenedWorkspaces({ queues: '', customers: '' })
    setDemoHistory({})
    setDemoTasks([])
    setDemoNotes({})
    // A report/calendar deep link must retain its full-list target across a project switch.
    setCustomerTab(customerTarget?.project === projectId ? 'list' : 'next')
    setCalculatorLead(null)
    setFollowUpTarget('')
    setSelected(null)
    setCall(null)
    setSearch('')
    setFilter('all')
    setError('')
    setModal(null)
    setPickQuery('')
    if (!projectId) return
    setLeads([])
    setSales([])
    setMeetings([])
    if (demo) {
      setLeads(
        syncDemoAgreementLeads(
          projectId,
          projectId === 'demo-1' ? structuredClone(demoLeads) : [],
          projectId === 'demo-1' ? demoSales : [],
        ),
      )
      setSales(projectId === 'demo-1' ? structuredClone(demoSales) : [])
      setMeetings(projectId === 'demo-1' ? initialMeetings() : [])
      return () => {
        cancelled = true
      }
    }
    setLoading(true)
    loadProjectRecords(projectId)
      .then(({ leads, sales, meetings }) => {
        if (!cancelled) {
          setLeads(leads)
          setSales(sales)
          setMeetings(meetings)
        }
      })
      .catch((e) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [projectId, demo])
  useEffect(() => {
    let cancelled = false
    setEligibility(null)
    setCall(null)
    setCallNote('')
    setCallbackTime('')
    if (!selected || projects.find((p) => p.id === projectId)?.role === 'partner') return
    if (demo) {
      setEligibility({
        allowed: !selected.blocked,
        reason: selected.blocked
          ? 'Reservert mot telefonsalg – mangler gyldig samtykke'
          : 'Kan ringes · B2B',
      })
      return
    }
    request<{ allowed: boolean; reason: string }>(
      `/projects/${projectId}/leads/${selected.id}/eligibility`,
    )
      .then((data) => !cancelled && setEligibility(data))
      .catch((e) => !cancelled && setError(e.message))
    return () => {
      cancelled = true
    }
  }, [selected?.id, projectId, demo])
  useEffect(() => {
    let cancelled = false
    setClosers([])
    if (modal !== 'meeting') return
    if (demo) {
      setClosers([{ id: 'demo-closer', name: 'Alex · Demo-closer' }])
      return
    }
    request<{ id: string; name: string }[]>(`/projects/${projectId}/closers`)
      .then((data) => !cancelled && setClosers(data))
      .catch((e) => !cancelled && setError(e.message))
    return () => {
      cancelled = true
    }
  }, [modal, projectId, demo])

  useEffect(() => {
    const role = projects.find((p) => p.id === projectId)?.role
    if (!role) return
    setView((current) =>
      (['reports', 'discovery'].includes(current) && !['leader', 'admin'].includes(role)) ||
      ([
        'tasks',
        'queues',
        'customers',
        'orders',
        'statistics',
        'calendar',
        'map',
        'team-meetings',
      ].includes(current) &&
        role === 'partner')
        ? 'overview'
        : current,
    )
  }, [projectId, projects])

  // SEKSJON: Avledet visning og rollefiltrering. Dette erstatter ikke API-autorisasjon.
  const project = projects.find((p) => p.id === projectId)
  const candidates = leads.filter(
    (l) =>
      !['sold', 'declined'].includes(l.status) &&
      (l.company + ' ' + l.contact).toLowerCase().includes(pickQuery.trim().toLowerCase()),
  )
  const earnings = sales.reduce((s, x) => s + x.allocation.seller, 0)
  const root = `/projects/${projectId}`
  const manager = project && ['leader', 'admin'].includes(project.role)
  const operator = Boolean(
    project && ['seller', 'booker', 'closer', 'leader', 'admin'].includes(project.role),
  )
  const visiblePages = navigation.filter(
    (item) =>
      item.id !== 'calendar' &&
      (item.id !== 'meetings' || customerMeetingsEnabled) &&
      (item.id !== 'sales' || !operator) &&
      (item.id !== 'team-meetings' || operator) &&
      (!['reports', 'discovery', 'products', 'queues', 'leads'].includes(item.id) || manager) &&
      (![
        'tasks',
        'queues',
        'customers',
        'orders',
        'statistics',
        'calendar',
        'map',
        'team-meetings',
      ].includes(item.id) ||
        operator),
  )
  function customerAction(lead: Lead, intent: 'followup' | 'order' | 'history') {
    if (intent === 'order') {
      setSelected(null)
      setModal(null)
      setCalculatorLead(lead)
      setView('orders')
    } else {
      setFollowUpTarget(intent === 'followup' ? lead.id : '')
      setSelected(lead)
    }
  }
  function replayTour(full: boolean) {
    setModal(null)
    setTourRun((run) => ({ owner: tourOwner, count: run.count + 1, full }))
  }
  const canSell = Boolean(project && ['seller', 'closer', 'leader', 'admin'].includes(project.role))

  useEffect(() => {
    setError('')
    setDeclining(false)
    setDeclineReason('')
    setRecycleTime('')
  }, [modal, selected?.id])
  // SEKSJON: Skrivehandlinger og oppfriskning. Felles ventetilstand hindrer dobbeltklikk.
  async function action(fn: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Noe gikk galt')
    } finally {
      setBusy(false)
    }
  }
  async function refresh() {
    if (demo) return
    const { leads, sales, meetings } = await loadProjectRecords(projectId)
    if (activeProject.current === projectId) {
      setLeads(leads)
      setSales(sales)
      setMeetings(meetings)
    }
  }
  async function login(email: string, password: string) {
    await action(async () => {
      if (!supabase) throw new Error('Innlogging er ikke konfigurert ennå.')
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) {
        if (error.code === 'invalid_credentials')
          throw new Error('E-postadressen eller passordet er feil. Prøv igjen.')
        if (error.status === 429)
          throw new Error('For mange forsøk. Vent litt før du prøver igjen.')
        throw new Error('Kunne ikke logge inn. Kontroller forbindelsen og prøv igjen.')
      }
    })
  }
  async function logout() {
    await action(async () => {
      if (authenticated && supabase) {
        const { error } = await supabase.auth.signOut()
        if (error) throw new Error('Kunne ikke logge ut. Prøv igjen.')
      }
      setCustomerTarget(null)
      setReportOrigin('')
      setMeetingFocus('')
      setReportTab('portfolio')
      setTourRun({ owner: '', count: 0, full: true })
      setUserId('')
      setDemo(false)
      setProjectId('')
      setProjects([])
      setLeads([])
      setSales([])
      setMeetings([])
      setSelected(null)
      setModal(null)
      setView('overview')
      setNotice('')
    })
  }
  // SEKSJON: Samtaleflyt. Serveren autoriserer først; utfallet lagres som en egen handling.
  async function startCall() {
    if (!selected) return
    await action(async () => {
      if (demo) {
        setCall({ id: 'demo-call', phone: '' })
        setNotice('Demonstrasjon: Samtale startet. Ingen nummer ringes.')
        return
      }
      const result = await request<{ id: string; phone: string }>(
        `${root}/leads/${selected.id}/call-authorization`,
        { method: 'POST' },
      )
      setCall(result)
      window.location.href = `tel:${result.phone}`
    })
  }
  async function logCall(outcome: string) {
    if (!selected || !call) return
    await action(async () => {
      if (outcome === 'declined' && !declineReason) throw new Error('Velg avslagsårsak.')
      const timing = outcome === 'declined' && declineReason === 'timing'
      const nextTime = outcome === 'callback' ? callbackTime : timing ? recycleTime : ''
      const callbackAt = nextTime ? osloInputToIso(nextTime) : null
      if (callbackAt && new Date(callbackAt) <= new Date())
        throw new Error('Velg et fremtidig tidspunkt')
      if (
        outcome === 'declined' &&
        declineReason === 'do_not_contact' &&
        callNote.trim().length < 3
      )
        throw new Error('Dokumenter kundens ønske i samtalenotatet')
      if (outcome === 'callback' && !callbackTime)
        throw new Error('Velg tidspunkt for tilbakekalling')
      if (outcome === 'callback' && new Date(callbackTime) <= new Date())
        throw new Error('Velg et fremtidig tidspunkt')
      if (demo) {
        const entry = {
          id: crypto.randomUUID(),
          completed_at: new Date().toISOString(),
          outcome,
          note: callNote.trim(),
          decline_reason: outcome === 'declined' ? declineReason : null,
        }
        setDemoHistory((history) => ({
          ...history,
          [selected.id]: [entry, ...(history[selected.id] || [])],
        }))
        setLeads((ls) =>
          ls.map((l) =>
            l.id === selected.id && ['callback', 'declined'].includes(outcome)
              ? {
                  ...l,
                  status: timing ? (callbackAt ? 'callback' : 'new') : outcome,
                  callback_at: callbackAt,
                  last_decline_reason:
                    outcome === 'declined' ? declineReason : l.last_decline_reason,
                  blocked:
                    l.blocked || (outcome === 'declined' && declineReason === 'do_not_contact'),
                }
              : l,
          ),
        )
      } else
        await request(`${root}/calls/${call.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            outcome,
            note: callNote.trim(),
            decline_reason: outcome === 'declined' ? declineReason : null,
            callback_at: callbackAt,
          }),
        })
      setCall(null)
      if (outcome === 'meeting' || (outcome === 'sale' && canSell)) {
        returnToLead.current = true
        setModal(outcome)
      } else setSelected(null)
      setNotice('Samtaleutfallet er registrert')
      await refresh()
    })
  }
  // SEKSJON: Registrering fra kundekortet og retur til riktig dialog.
  function closeRegistration() {
    setModal(null)
    if (!returnToLead.current) setSelected(null)
    returnToLead.current = true
  }
  async function submitLead(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    await action(async () => {
      const body = {
        company: String(data.get('company')),
        contact: String(data.get('contact')),
        phone: String(data.get('phone')),
        kind: String(data.get('kind')),
        org_number: String(data.get('org_number')) || null,
      }
      if (demo)
        setLeads((ls) => [
          ...ls,
          {
            ...body,
            kind: body.kind as 'b2b' | 'b2c',
            id: crypto.randomUUID(),
            project_id: projectId,
            status: 'new',
            priority: 50,
            industry: '',
            city: '',
            summary: '',
            blocked: body.kind === 'b2c',
            enrichment: {},
          },
        ])
      else await request(`${root}/leads`, { method: 'POST', body: JSON.stringify(body) })
      setModal(null)
      setNotice('Lead lagt til')
      await refresh()
    })
  }
  function agreementChanged() {
    if (demo) {
      setLeads((current) => syncDemoAgreementLeads(projectId, current, sales))
    } else void refresh().catch((e) => setError(e.message))
  }
  useEffect(() => {
    setSelected((current) =>
      current ? leads.find((lead) => lead.id === current.id) || current : null,
    )
  }, [leads])
  async function submitMeeting(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    if (!selected) return
    await action(async () => {
      const start = new Date(String(data.get('starts')))
      if (start <= new Date()) throw new Error('Velg et fremtidig tidspunkt')
      const body = {
        lead_id: selected.id,
        closer_id: String(data.get('closer')),
        starts_at: start.toISOString(),
        ends_at: new Date(start.getTime() + 30 * 60000).toISOString(),
        qualification: {
          behov: String(data.get('needs')),
          budsjett: String(data.get('budget')),
          beslutningstaker: String(data.get('decision')),
          tidslinje: String(data.get('timeline')),
        },
      }
      if (demo) {
        setMeetings((ms) => [...ms, { ...body, id: crypto.randomUUID(), outcome: 'booked' }])
        setLeads((ls) => ls.map((l) => (l.id === selected.id ? { ...l, status: 'meeting' } : l)))
      } else {
        await request(`${root}/leads/${selected.id}/reserve`, { method: 'POST' })
        await request(`${root}/meetings`, { method: 'POST', body: JSON.stringify(body) })
      }
      setModal(null)
      setSelected(null)
      setNotice('Møte registrert. Kalenderutsending er ikke aktivert ennå.')
      await refresh()
    })
  }
  // SEKSJON: Eksport av data brukeren allerede har tilgang til.
  function download(content: string, name: string, type = 'text/csv;charset=utf-8') {
    const url = URL.createObjectURL(new Blob([content], { type }))
    const a = document.createElement('a')
    a.href = url
    a.download = name
    a.click()
    URL.revokeObjectURL(url)
  }
  async function exportSales() {
    await action(async () => {
      if (demo) {
        download(
          'sale_id,amount_ore,status\n' +
            sales.map((s) => `${s.id},${s.amount_ore},${s.status}`).join('\n'),
          'demo-salg.csv',
        )
        return
      }
      const { data } = await supabase!.auth.getSession()
      const res = await fetch(`${apiUrl}${root}/exports/sales.csv`, {
        headers: { Authorization: `Bearer ${data.session?.access_token}` },
        cache: 'no-store',
      })
      if (!res.ok) throw new Error('Kunne ikke eksportere salg')
      download(await res.text(), 'salg.csv')
    })
  }

  // SEKSJON: Inngangsskjermene vises før selve arbeidsflaten.
  if (settingPassword)
    return (
      <PasswordSetup
        ready={authenticated}
        restoring={restoringSession}
        onDone={() => {
          const url = new URL(window.location.href)
          url.searchParams.delete('auth')
          url.hash = ''
          window.history.replaceState(null, '', url.pathname + url.search)
          setSettingPassword(false)
          setDemo(false)
          setError('')
        }}
      />
    )
  if (!demo && (!authenticated || restoringSession))
    return (
      <Login
        configured={Boolean(supabase)}
        restoring={restoringSession}
        busy={busy}
        error={error}
        onLogin={login}
        onDemo={() => {
          resetCommerceDemo()
          setDemo(true)
          setError('')
          setView('overview')
        }}
      />
    )

  // SEKSJON: Arbeidsflate, funksjonsvisninger og delte dialoger.
  return (
    <div className={cn('app-shell', navCollapsed && 'nav-collapsed')}>
      {sidebar && (
        <button
          className="sidebar-overlay"
          aria-label="Lukk meny"
          onClick={() => setSidebar(false)}
        />
      )}
      <header className="console-header">
        <a
          href="#"
          className="brand"
          onClick={(e) => {
            e.preventDefault()
            setView('overview')
            setSidebar(false)
          }}
        >
          <span className="brand-icon">n</span>
          <span className="brand-word">Nexflow</span>
          <span className="brand-sub">CRM</span>
        </a>
        <button
          className="nav-collapse"
          aria-label={navCollapsed ? 'Utvid sidemenyen' : 'Minimer sidemenyen'}
          title={navCollapsed ? 'Utvid sidemenyen' : 'Minimer sidemenyen'}
          onClick={() => setNavCollapsed((value) => !value)}
        >
          {navCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
        </button>
        <nav
          ref={navRef}
          id="workspace-menu"
          aria-label="Hovedmeny"
          className={cn('console-nav', sidebar && 'console-nav-open')}
        >
          <div className="mobile-nav-title">
            <span>Arbeidsområde</span>
            <button aria-label="Lukk navigasjon" onClick={() => setSidebar(false)}>
              <X size={20} />
            </button>
          </div>
          {visiblePages.map((item) => (
            <Fragment key={item.id}>
              {item.id === 'overview' && <div className="nav-caption">ARBEIDSDAGEN</div>}
              {item.id === 'orders' && <div className="nav-caption">SALG OG DIALOG</div>}
              {item.id === 'discovery' && <div className="nav-caption">ARBEIDSOMRÅDE</div>}
              <button
                title={item.label}
                data-tour-page={item.id}
                className={cn(
                  'nav-item',
                  (view === item.id ||
                    (operator && item.id === 'tasks' && ['calendar', 'meetings'].includes(view)) ||
                    (item.id === 'orders' && view === 'sales' && operator)) &&
                    'active',
                )}
                aria-current={
                  view === item.id ||
                  (operator && item.id === 'tasks' && ['calendar', 'meetings'].includes(view)) ||
                  (item.id === 'orders' && view === 'sales' && operator)
                    ? 'page'
                    : undefined
                }
                onClick={() => {
                  setReportOrigin('')
                  setCustomerTarget(null)
                  setOrderTarget(null)
                  setMeetingFocus('')
                  setView(item.id)
                  if (item.id === 'queues' || item.id === 'customers')
                    setOpenedWorkspaces((prev) => ({ ...prev, [item.id]: projectId }))
                  setSearch('')
                  setFilter('all')
                  setSelected(null)
                  setSidebar(false)
                }}
              >
                <item.icon size={17} />
                <span>{item.label}</span>
                {item.id === 'meetings' && meetings.length > 0 && (
                  <span className="nav-count">{meetings.length}</span>
                )}
              </button>
              <div data-tour-slot={item.id} className="tour-nav-slot" />
            </Fragment>
          ))}
        </nav>
        <div className="console-header-tools">
          <button
            className="console-tool"
            aria-label={appearance.theme === 'dark' ? 'Bytt til lyst tema' : 'Bytt til mørkt tema'}
            title={appearance.theme === 'dark' ? 'Lyst tema' : 'Mørkt tema'}
            disabled={appearance.saving}
            onClick={() => appearance.choose(appearance.theme === 'dark' ? 'light' : 'dark')}
          >
            {appearance.theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          {!demo && (
            <button
              className="console-tool refresh-tool"
              aria-label="Oppdater prosjekt"
              disabled={busy || loading || !projectId}
              onClick={() =>
                action(async () => {
                  await refresh()
                  setRefreshCount((n) => n + 1)
                  setNotice('Prosjektet er oppdatert.')
                })
              }
            >
              <RefreshCw size={18} />
            </button>
          )}
          <button
            className="console-tool"
            data-tour="help"
            title="Hjelp og omvisning"
            aria-label="Vis informasjon"
            onClick={() => setModal('help')}
          >
            <CircleHelp size={19} />
          </button>
          <div className="console-identity">
            <span>PARTNERHUBEN</span>
            <strong>{demo ? 'Demonstrasjon' : project?.role || 'Innlogget'}</strong>
          </div>
          <button
            className="console-user"
            aria-label="Logg ut"
            title="Logg ut"
            disabled={busy}
            onClick={logout}
          >
            <span>{demo ? 'DE' : 'DU'}</span>
            <LogOut size={14} />
          </button>
          <button
            ref={menuRef}
            aria-controls="workspace-menu"
            className="mobile-menu"
            aria-label="Åpne meny"
            aria-expanded={sidebar}
            onClick={() => setSidebar(true)}
          >
            <Menu size={22} />
          </button>
        </div>
      </header>
      <div id="tour-menu-hint" className="tour-mobile-slot" />
      <div className="main-shell" inert={sidebar}>
        {demo && (
          <div className="demo-banner">
            <span>
              <span className="demo-dot" />
              Demo · Fiktive data i denne økten
            </span>
            <button disabled={busy} onClick={logout}>
              Avslutt demo <X size={13} />
            </button>
          </div>
        )}
        {!online && (
          <div className="error-banner">
            Du er frakoblet. Ringing og registrering krever nettilgang.
          </div>
        )}
        {error && !modal && !selected && (
          <div className="error-banner" role="alert">
            {error}
            <button onClick={() => setError('')} aria-label="Lukk feilmelding">
              <X size={16} />
            </button>
          </div>
        )}
        <main className="content" data-view={view}>
          <div className="page-heading">
            <div>
              <h1>
                {operator && ['calendar', 'meetings', 'tasks'].includes(view)
                  ? 'Oppfølging'
                  : view === 'sales' && operator
                    ? 'Avtaler'
                    : view === 'overview'
                      ? 'Oversikt'
                      : navigation.find((n) => n.id === view)?.label}
              </h1>
              <p>
                {operator && ['calendar', 'meetings', 'tasks'].includes(view)
                  ? 'Kalender, oppringinger og oppgaver samlet på ett sted.'
                  : descriptions[view]}
              </p>
            </div>
            <div className="heading-actions">
              {operator && projectId && (
                <WorkdayAgenda
                  key={projectId}
                  projectId={projectId}
                  demo={demo}
                  leads={leads}
                  tasks={demoTasks}
                  revision={dialogueVersion + refreshCount}
                  onLead={(id) => openCustomer(projectId, id)}
                  onCalendar={() => setView('calendar')}
                  onTeamMeetings={() => setView('team-meetings')}
                />
              )}
              <span className={cn('connection', !online && 'offline')}>
                <i />
                {online ? 'På nett' : 'Frakoblet'}
              </span>
              <label className="project-picker">
                <BriefcaseBusiness size={16} />
                <select
                  aria-label="Aktivt prosjekt"
                  disabled={busy}
                  value={projectId}
                  onChange={(e) => {
                    setCustomerTarget(null)
                    setReportOrigin('')
                    setMeetingFocus('')
                    setProjectId(e.target.value)
                  }}
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              {['overview', 'leads', 'customers'].includes(view) && operator && (
                <Button
                  data-tour="new-lead"
                  disabled={!project?.active || !online}
                  onClick={() => setModal('lead')}
                >
                  <Plus />
                  Nytt lead
                </Button>
              )}
              {view === 'meetings' && operator && (
                <Button
                  data-tour="meeting-sale"
                  disabled={!project?.active || !online}
                  onClick={() => {
                    setPickQuery('')
                    setModal(view === 'meetings' ? 'pick-meeting' : 'pick-sale')
                  }}
                >
                  <Plus />
                  {view === 'meetings' ? 'Book møte' : 'Registrer avtale'}
                </Button>
              )}
            </div>
          </div>
          {loading ? (
            <div className="empty-state">
              <Loader2 className="animate-spin" />
              <h3>Henter arbeidsdagen din…</h3>
            </div>
          ) : !project ? (
            <div className="empty-state">
              <BriefcaseBusiness />
              <h3>Ingen tilgjengelige prosjekter</h3>
              <p>
                {error
                  ? 'Prosjektlisten kunne ikke hentes.'
                  : 'En administrator må tildele deg et prosjekt.'}
              </p>
              <Button
                variant="outline"
                onClick={() => {
                  setError('')
                  setProjectAttempt((n) => n + 1)
                }}
              >
                Hent prosjekter på nytt
              </Button>
            </div>
          ) : (
            <>
              {appearance.error && view !== 'settings' && (
                <p role="alert" className="form-error">
                  {appearance.error}
                </p>
              )}
              <Suspense
                fallback={
                  <p className="empty-state" role="status" data-workspace-loading>
                    Åpner arbeidsområdet…
                  </p>
                }
              >
                {customerMeetingsEnabled &&
                  operator &&
                  ['tasks', 'calendar', 'meetings'].includes(view) && (
                    <div
                      className="customer-work-tabs"
                      role="group"
                      aria-label="Oppfølgingsvisning"
                    >
                      <Button
                        variant="outline"
                        aria-pressed={view !== 'meetings'}
                        onClick={() => setView('tasks')}
                      >
                        Kalender og oppgaver
                      </Button>
                      <Button
                        variant="outline"
                        aria-pressed={view === 'meetings'}
                        onClick={() => setView('meetings')}
                      >
                        Kundemøter
                      </Button>
                    </div>
                  )}
                {operator && ['orders', 'sales'].includes(view) && (
                  <div className="customer-work-tabs" role="group" aria-label="Avtaler og salg">
                    <Button
                      variant="outline"
                      aria-pressed={view === 'orders'}
                      onClick={() => setView('orders')}
                    >
                      Avtaler under arbeid
                    </Button>
                    <Button
                      variant="outline"
                      aria-pressed={view === 'sales'}
                      onClick={() => setView('sales')}
                    >
                      Salgsarkiv og opptjening
                    </Button>
                  </div>
                )}
                {view === 'team-meetings' && operator && (
                  <TeamMeetings
                    onChanged={dialogueChanged}
                    key={projectId}
                    projectId={projectId}
                    demo={demo}
                    manager={Boolean(manager)}
                  />
                )}
                {view === 'orders' && operator && (
                  <OrdersWorkspace
                    key={projectId}
                    projectId={projectId}
                    role={project.role}
                    demo={demo}
                    leads={leads}
                    initialLead={calculatorLead?.project_id === projectId ? calculatorLead : null}
                    onCalculatorClosed={() => setCalculatorLead(null)}
                    onManageServices={manager ? () => setView('products') : undefined}
                    initialOrderId={orderTarget?.project === projectId ? orderTarget.id : undefined}
                    onDetailClosed={() => setOrderTarget(null)}
                    onLead={(id) => openCustomer(projectId, id)}
                    onAgreementChanged={agreementChanged}
                  />
                )}
                {view === 'products' && manager && (
                  <ProductCatalog
                    key={projectId}
                    projectId={projectId}
                    role={project.role}
                    demo={demo}
                    leads={leads}
                  />
                )}
                {(view === 'calendar' || view === 'tasks') && operator && (
                  <ActivityCalendar
                    key={projectId}
                    refreshVersion={dialogueVersion + refreshCount}
                    onChanged={dialogueChanged}
                    projectId={projectId}
                    role={project.role}
                    demo={demo}
                    userId={userId}
                    leads={leads}
                    meetings={meetings}
                    demoFollowUps={demoTasks}
                    onOrders={openOrder}
                    setDemoFollowUps={setDemoTasks}
                    onLead={(id) => openCustomer(projectId, id)}
                    onCreateMeeting={() => {
                      setPickQuery('')
                      setModal('pick-meeting')
                    }}
                  />
                )}
                {view === 'statistics' && operator && (
                  <PersonalStatistics
                    key={projectId}
                    projectId={projectId}
                    role={project.role}
                    demo={demo}
                    userId={userId}
                    demoSales={sales}
                    demoCalls={demoHistory}
                    onLead={(id) => openCustomer(projectId, id)}
                  />
                )}
                {view === 'map' && operator && (
                  <CustomerMap
                    key={projectId}
                    projectId={projectId}
                    demo={demo}
                    manager={Boolean(manager)}
                    leads={leads}
                    onLead={(id) => openCustomer(projectId, id)}
                  />
                )}
                {view === 'settings' && (
                  <WorkspaceSettings
                    {...appearance}
                    demo={demo}
                    onTour={() => replayTour(true)}
                    onProjects={() => setView('projects')}
                  />
                )}
                {view === 'overview' && operator && (
                  <>
                    <DayFollowUp
                      key={'attention:' + projectId}
                      projectId={projectId}
                      demo={demo}
                      leads={leads}
                      onCustomer={(id) => openCustomer(projectId, id)}
                      onOrders={() => setView('orders')}
                    />
                    <SalesDayActivity
                      key={projectId}
                      projectId={projectId}
                      role={project.role}
                      demo={demo}
                      userId={userId}
                      demoSales={sales}
                      demoCalls={demoHistory}
                    />
                  </>
                )}
              </Suspense>
              {view === 'customers' && operator && (
                <div className="customer-work-tabs" aria-label="Kundevisning">
                  <Button
                    variant="outline"
                    aria-pressed={customerTab === 'next'}
                    onClick={() => setCustomerTab('next')}
                  >
                    Ringemodus
                  </Button>
                  <Button
                    variant="outline"
                    aria-pressed={customerTab === 'list'}
                    onClick={() => setCustomerTab('list')}
                  >
                    Full liste
                  </Button>
                  {customerTab === 'next' && (
                    <Button variant="ghost" onClick={() => setCustomerTab('list')}>
                      ← Tilbake til kundeoversikten
                    </Button>
                  )}
                </div>
              )}
              {operator &&
                (view === 'customers' ||
                  view === 'queues' ||
                  (demo &&
                    (openedWorkspaces.queues === projectId ||
                      openedWorkspaces.customers === projectId))) && (
                  <div
                    hidden={view !== 'queues' && !(view === 'customers' && customerTab === 'next')}
                  >
                    <CallQueues
                      embedded={view === 'customers'}
                      active={view === 'queues' || (view === 'customers' && customerTab === 'next')}
                      onCustomerAction={customerAction}
                      onDemoProspect={(lead) => {
                        if (demo && activeProject.current === lead.project_id)
                          setLeads((items) => [...items, lead])
                      }}
                      renderDialogue={(lead) => (
                        <CustomerDialogue
                          projectId={projectId}
                          lead={lead}
                          demo={demo}
                          demoNotes={demoNotes}
                          setDemoNotes={setDemoNotes}
                          demoTasks={demoTasks}
                          setDemoTasks={setDemoTasks}
                          refreshVersion={dialogueVersion}
                          onChanged={dialogueChanged}
                        />
                      )}
                      demoTasks={demoTasks}
                      revision={dialogueVersion}
                      key={projectId + ':' + refreshCount}
                      project={project}
                      leads={leads}
                      demo={demo}
                      onRefresh={refresh}
                      demoHistory={demoHistory}
                      dispositionOpen={Boolean(selected || modal)}
                      onDisposition={(lead, kind) => {
                        returnToLead.current = false
                        setSelected(lead)
                        setModal(kind)
                      }}
                      onDemoCall={(leadId, entry, callbackAt) => {
                        setDemoHistory((h) => ({ ...h, [leadId]: [entry, ...(h[leadId] || [])] }))
                        if (['callback', 'declined'].includes(entry.outcome))
                          setLeads((ls) =>
                            ls.map((l) =>
                              l.id === leadId
                                ? {
                                    ...l,
                                    status:
                                      entry.outcome === 'declined' &&
                                      entry.decline_reason === 'timing'
                                        ? callbackAt
                                          ? 'callback'
                                          : 'new'
                                        : entry.outcome,
                                    callback_at: callbackAt,
                                    last_decline_reason:
                                      entry.decline_reason || l.last_decline_reason,
                                    blocked: l.blocked || entry.decline_reason === 'do_not_contact',
                                  }
                                : l,
                            ),
                          )
                      }}
                    />
                  </div>
                )}
              {operator &&
                (view === 'customers' || (demo && openedWorkspaces.customers === projectId)) && (
                  <div hidden={view !== 'customers' || customerTab !== 'list'}>
                    {reportOrigin && (
                      <button
                        className="text-link record-back"
                        onClick={() => {
                          setProjectId(reportOrigin)
                          setView('reports')
                          setReportOrigin('')
                        }}
                      >
                        ← Tilbake til rapporten
                      </button>
                    )}
                    <CustomerWorkspace
                      refreshVersion={dialogueVersion}
                      onChanged={dialogueChanged}
                      onOrder={openOrder}
                      onAgreementChanged={agreementChanged}
                      active={view === 'customers' && customerTab === 'list'}
                      target={customerTarget}
                      demoTasks={demoTasks}
                      setDemoTasks={setDemoTasks}
                      demoNotes={demoNotes}
                      setDemoNotes={setDemoNotes}
                      key={projectId + ':' + refreshCount}
                      projectId={projectId}
                      demo={demo}
                      role={project.role}
                      leads={leads}
                      onLead={setSelected}
                      sales={sales}
                      meetings={meetings}
                      demoCalls={demoHistory}
                    />
                  </div>
                )}
              {view === 'overview' && (
                <ConsoleOverview
                  leads={leads}
                  onLeads={openLeadList}
                  onFollowUps={() => setView('tasks')}
                  onSales={() => setView('orders')}
                />
              )}
              {view === 'discovery' && manager && (
                <CompanyDiscovery
                  key={projectId}
                  project={project}
                  demo={demo}
                  onCustomer={(id) => openCustomer(projectId, id)}
                  onQueues={() => {
                    setView('queues')
                    setRefreshCount((n) => n + 1)
                    void refresh().catch((e) => setError(e.message))
                  }}
                />
              )}
              {(view === 'overview' || view === 'leads') && (
                <LeadListPanel
                  view={view}
                  projectDescription={project.description}
                  leads={leads}
                  filter={filter}
                  setFilter={setFilter}
                  search={search}
                  setSearch={setSearch}
                  leadLayout={leadLayout}
                  setLeadLayout={setLeadLayout}
                  openLeadList={openLeadList}
                  onSelect={setSelected}
                />
              )}
              {view === 'meetings' && (
                <div className="meeting-grid">
                  {meetingFocus && (
                    <Button variant="outline" onClick={() => setMeetingFocus('')}>
                      Vis alle møter
                    </Button>
                  )}
                  {meetings
                    .filter((m) => !meetingFocus || m.id === meetingFocus)
                    .map((m) => (
                      <section className="panel meeting-card" key={m.id}>
                        <div className="panel-heading">
                          <span className="stat-icon purple">
                            <CalendarDays size={19} />
                          </span>
                          <span className="badge badge-meeting">
                            {meetingOutcomeLabel(m.outcome)}
                          </span>
                        </div>
                        <h2>
                          {operator ? (
                            <button
                              className="record-name"
                              onClick={() => openCustomer(projectId, m.lead_id)}
                            >
                              {leads.find((l) => l.id === m.lead_id)?.company || 'Åpne kundeprofil'}
                            </button>
                          ) : (
                            leads.find((l) => l.id === m.lead_id)?.company || 'Kvalifiseringsmøte'
                          )}
                        </h2>
                        <p>
                          <Clock3 size={15} />
                          {dateLabel(m.starts_at)}
                        </p>
                        <dl>
                          {Object.entries(m.qualification).map(([k, v]) => (
                            <div key={k}>
                              <dt>{k}</dt>
                              <dd>{v || 'Ikke oppgitt'}</dd>
                            </div>
                          ))}
                        </dl>
                        <MeetingActions
                          meeting={m}
                          projectId={projectId}
                          company={
                            leads.find((l) => l.id === m.lead_id)?.company || 'Kvalifiseringsmøte'
                          }
                          demo={demo}
                          role={project.role}
                          sold={leads.some((l) => l.id === m.lead_id && l.status === 'sold')}
                          onChange={(outcome) =>
                            setMeetings((rows) =>
                              rows.map((row) => (row.id === m.id ? { ...row, outcome } : row)),
                            )
                          }
                        />
                      </section>
                    ))}
                  {!meetings.length && (
                    <div className="empty-state panel">
                      <CalendarDays />
                      <h3>Plass til nye muligheter</h3>
                      <p>Åpne et lead og velg «Book møte».</p>
                      <Button onClick={() => openLeadList()}>
                        Gå til ringelisten <ArrowRight />
                      </Button>
                    </div>
                  )}
                </div>
              )}
              {view === 'sales' && (
                <>
                  <div className="sales-summary">
                    <div>
                      <span className="eyebrow">REGISTRERT OPPTJENING</span>
                      <h2>{money(earnings)}</h2>
                      <p>Foreløpig provisjon. Godkjenning og vilkår avgjør utbetaling.</p>
                    </div>
                    <Button
                      variant="outline"
                      disabled={busy || !manager || (!demo && !online)}
                      onClick={exportSales}
                    >
                      <ArrowDownToLine />
                      Eksporter CSV
                    </Button>
                  </div>
                  <section className="panel">
                    <div className="panel-heading">
                      <h2>Salg i prosjektet</h2>
                      <span className="count-pill">{sales.length}</span>
                    </div>
                    {sales.map((s) => (
                      <div className="sale-row" key={s.id}>
                        <div className="company-avatar color-0">
                          <CheckCircle2 size={22} />
                        </div>
                        <div>
                          <strong>
                            {operator ? (
                              <button
                                className="record-name"
                                onClick={() => openCustomer(projectId, s.lead_id, true)}
                              >
                                {leads.find((l) => l.id === s.lead_id)?.company ||
                                  'Åpne kundeprofil'}
                              </button>
                            ) : (
                              leads.find((l) => l.id === s.lead_id)?.company || 'Salg'
                            )}
                          </strong>
                          <small>{dateLabel(s.created_at)}</small>
                        </div>
                        <div>
                          <strong>{money(s.amount_ore)}</strong>
                          <small>Provisjon {money(s.allocation.seller)}</small>
                        </div>
                        <Badge status={s.status} />
                        {(manager || s.can_manage_documents) && (
                          <SaleDocuments key={s.id} project={project} sale={s} demo={demo} />
                        )}
                        {manager && s.status === 'registered' && (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={busy}
                            onClick={() =>
                              action(async () => {
                                if (demo)
                                  setSales((ss) =>
                                    ss.map((x) =>
                                      x.id === s.id ? { ...x, status: 'approved' } : x,
                                    ),
                                  )
                                else
                                  await request(`${root}/sales/${s.id}/approve`, { method: 'POST' })
                                setNotice('Salget er godkjent')
                                await refresh()
                              })
                            }
                          >
                            Godkjenn
                          </Button>
                        )}
                      </div>
                    ))}
                    {!sales.length && (
                      <div className="empty-state">
                        <Wallet />
                        <h3>Her vokser resultatene dine</h3>
                        <p>
                          Ingen historiske produktsalg. Nye nettsideavtaler registreres under
                          Avtaler.
                        </p>
                      </div>
                    )}
                  </section>
                </>
              )}
              {view === 'projects' ? (
                <section key="projects" aria-label="Prosjektadministrasjon">
                  <div className="project-grid">
                    {projects.map((p, i) => (
                      <section className="panel project-card" key={p.id}>
                        <div className="panel-heading">
                          <span className={`company-avatar color-${i}`}>
                            <BriefcaseBusiness size={23} />
                          </span>
                          <span className="badge badge-new">{p.active ? 'Aktivt' : 'Pauset'}</span>
                        </div>
                        <h2>{p.name}</h2>
                        <p>{p.description}</p>
                        <div className="project-meta">
                          <span>{p.kind.toUpperCase()}</span>
                          <span>Din rolle: {p.role}</span>
                        </div>
                        <ProjectSettings
                          project={p}
                          demo={demo}
                          onSaved={(value) =>
                            setProjects((rows) =>
                              rows.map((row) =>
                                row.id === p.id ? { ...row, project_type: value } : row,
                              ),
                            )
                          }
                        />
                        <Button
                          data-tour="open-project"
                          variant={p.id === projectId ? 'outline' : 'default'}
                          onClick={() => {
                            setProjectId(p.id)
                            setView('leads')
                          }}
                        >
                          {p.id === projectId ? 'Åpne prosjekt' : 'Bytt til prosjekt'}
                          <ArrowRight />
                        </Button>
                      </section>
                    ))}
                  </div>
                  {manager && !demo && (
                    <ProjectAccess
                      key={'ProjectAccess:' + projectId + ':' + refreshCount}
                      projectId={projectId}
                      admin={project.role === 'admin'}
                      projects={projects}
                    />
                  )}
                </section>
              ) : (view === 'tasks' || view === 'calendar') && operator ? (
                <section key="tasks" aria-label="Oppfølgingsoppgaver">
                  <SpecialistInbox
                    key={projectId}
                    projectId={projectId}
                    demo={demo}
                    manager={Boolean(manager)}
                  />
                  <FollowUps
                    refreshVersion={dialogueVersion}
                    onChanged={dialogueChanged}
                    demoTasks={demoTasks}
                    setDemoTasks={setDemoTasks}
                    key={'tasks:' + projectId + ':' + refreshCount}
                    projectId={projectId}
                    demo={demo}
                    manager={Boolean(manager)}
                    leads={leads}
                    onLead={setSelected}
                  />
                </section>
              ) : null}
            </>
          )}
          {manager && (view === 'reports' || (reportOrigin && view === 'customers')) && (
            <section
              key="reports"
              hidden={view !== 'reports' || loading}
              aria-label="Prosjektrapporter"
            >
              <div className="report-switch" role="group" aria-label="Rapportvisning">
                <button
                  aria-pressed={reportTab === 'portfolio'}
                  onClick={() => setReportTab('portfolio')}
                >
                  Lederoversikt
                </button>
                <button
                  aria-pressed={reportTab === 'analysis'}
                  onClick={() => setReportTab('analysis')}
                >
                  Prosjektanalyse
                </button>
              </div>
              {reportTab === 'portfolio' ? (
                <SalesPortfolio
                  active={view === 'reports' && !loading}
                  onCustomer={openCustomer}
                  key={'SalesPortfolio:' + (reportOrigin || projectId) + ':' + refreshCount}
                  projects={projects}
                  currentProject={projectId}
                  demo={demo}
                  demoSales={sales}
                  demoLeads={leads}
                  demoHistory={demoHistory}
                  demoMeetings={meetings}
                />
              ) : (
                <Reports
                  active={view === 'reports' && !loading}
                  leads={leads}
                  onCustomer={openCustomer}
                  key={'Reports:' + projectId + ':' + refreshCount}
                  projectId={projectId}
                  demo={demo}
                />
              )}
            </section>
          )}
        </main>
      </div>
      <WorkspaceTour
        key={tourOwner + ':' + tourRun.count}
        owner={tourOwner}
        view={view}
        pages={visiblePages}
        full={tourRun.owner !== tourOwner || tourRun.full}
        menuOpen={sidebar}
        closeMenu={() => setSidebar(false)}
        ready={Boolean(project) && !loading && !modal && !selected}
        replay={tourRun.owner === tourOwner && tourRun.count > 0}
      />
      {notice && (
        <div className="toast" role="status">
          <CheckCircle2 size={19} />
          {notice}
          <button onClick={() => setNotice('')} aria-label="Lukk varsel">
            <X size={16} />
          </button>
        </div>
      )}
      <Dialog
        open={!!selected && !modal}
        onOpenChange={(open) => {
          if (!open) setSelected(null)
        }}
        title={selected?.company || 'Lead'}
        wide
        description={`${selected?.contact || 'Ingen kontaktperson'} · ${selected?.city || project?.name || ''}`}
      >
        {selected && (
          <div className="lead-detail">
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
            <div className="detail-tags">
              <Badge status={selected.status} />
              <span className="badge">{selected.kind.toUpperCase()}</span>
            </div>
            <FollowUpBanner
              key={selected.id}
              projectId={projectId}
              lead={selected}
              demo={demo}
              tasks={demoTasks}
              revision={dialogueVersion}
            />
            <LeadBrief lead={selected} projectId={projectId} demo={demo} />
            {selected.kind === 'b2b' && <BusinessFacts info={selected.enrichment || {}} compact />}
            {operator && (
              <CallHistory
                key={`${projectId}:${selected.id}`}
                projectId={projectId}
                leadId={selected.id}
                demoEntries={demo ? demoHistory[selected.id] || [] : undefined}
                manager={Boolean(manager)}
              />
            )}
            <div
              className={cn('eligibility-box', eligibility && !eligibility.allowed && 'blocked')}
            >
              <ShieldCheck size={18} />
              <span>
                {eligibility?.reason ||
                  (operator
                    ? 'Kontrollerer ringetillatelse…'
                    : 'Din rolle gir lesetilgang til kontakten.')}
              </span>
            </div>
            {call ? (
              <div className="call-outcomes">
                <h3>Hvordan gikk samtalen?</h3>
                <p>
                  {demo
                    ? 'Ingen ekte samtale er startet.'
                    : 'Registrer utfallet når samtalen er ferdig.'}
                </p>
                <label className="form-label">
                  Samtalenotat
                  <textarea
                    rows={3}
                    maxLength={4000}
                    value={callNote}
                    onChange={(e) => setCallNote(e.target.value)}
                    placeholder="Kundens behov, innvendinger og avtalt neste steg"
                  />
                </label>
                <div className="outcome-grid">
                  {[
                    ['answered', 'Svar'],
                    ['no_answer', 'Ikke svar'],
                    ['meeting', 'Møte'],
                    ['sale', 'Salg'],
                    ['declined', 'Nei / avslag'],
                  ]
                    .filter(([id]) => customerMeetingsEnabled || id !== 'meeting')
                    .map(([id, label]) => (
                      <Button
                        key={id}
                        variant="outline"
                        disabled={busy}
                        onClick={() => (id === 'declined' ? setDeclining(true) : logCall(id))}
                      >
                        {label}
                      </Button>
                    ))}
                </div>
                {declining && (
                  <div className="form-stack">
                    <DeclineReason value={declineReason} onChange={setDeclineReason} />
                    <DeclineTiming
                      reason={declineReason}
                      value={recycleTime}
                      onChange={setRecycleTime}
                    />
                    <Button disabled={busy || !declineReason} onClick={() => logCall('declined')}>
                      Lagre avslag
                    </Button>
                  </div>
                )}
                <label className="form-label">
                  Oppringing
                  <input
                    type="datetime-local"
                    value={callbackTime}
                    onChange={(e) => setCallbackTime(e.target.value)}
                  />
                </label>
                <Button
                  variant="outline"
                  disabled={busy || !callbackTime}
                  onClick={() => logCall('callback')}
                >
                  Lagre tilbakekalling
                </Button>
                <p className="muted text-xs">
                  Ved møte eller salg åpnes registreringen etter lagring når rollen din tillater
                  det.
                </p>
              </div>
            ) : (
              <>
                <Button
                  className="w-full"
                  disabled={
                    busy ||
                    !operator ||
                    !online ||
                    !eligibility?.allowed ||
                    ['sold', 'declined'].includes(selected.status)
                  }
                  onClick={startCall}
                >
                  <Phone />
                  {demo ? 'Simuler samtale' : 'Ring kontakt'}
                </Button>
                <div className="detail-actions">
                  <Button
                    variant="outline"
                    disabled={busy || !operator || !online || selected.status === 'declined'}
                    onClick={() =>
                      setFollowUpTarget((current) => (current === selected.id ? '' : selected.id))
                    }
                  >
                    Oppfølging
                  </Button>
                  {canSell && (
                    <Button
                      variant="outline"
                      disabled={busy || !online || ['sold', 'declined'].includes(selected.status)}
                      onClick={() => customerAction(selected, 'order')}
                    >
                      Legg inn bestilling
                    </Button>
                  )}
                  {customerMeetingsEnabled && (
                    <Button
                      variant="outline"
                      disabled={
                        busy ||
                        !operator ||
                        !online ||
                        ['sold', 'declined'].includes(selected.status)
                      }
                      onClick={() => {
                        returnToLead.current = true
                        setModal('meeting')
                      }}
                    >
                      <CalendarDays /> Book møte
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    disabled={
                      busy || !canSell || !online || ['sold', 'declined'].includes(selected.status)
                    }
                    onClick={() => {
                      returnToLead.current = true
                      setModal('sale')
                    }}
                  >
                    <Plus />
                    Registrer avtale
                  </Button>
                </div>
              </>
            )}
            {operator && (
              <>
                {meetings
                  .filter(
                    (meeting) =>
                      meeting.lead_id === selected.id &&
                      meeting.outcome === 'booked' &&
                      new Date(meeting.ends_at) > new Date(),
                  )
                  .map((meeting) => (
                    <p key={meeting.id}>Planlagt møte · {dateLabel(meeting.starts_at)}</p>
                  ))}
                <CustomerDialogue
                  openTask={followUpTarget === selected.id}
                  refreshVersion={dialogueVersion}
                  onChanged={dialogueChanged}
                  key={`dialogue:${projectId}:${selected.id}`}
                  projectId={projectId}
                  lead={selected}
                  demo={demo}
                  demoNotes={demoNotes}
                  setDemoNotes={setDemoNotes}
                  demoTasks={demoTasks}
                  setDemoTasks={setDemoTasks}
                />
                <details className="lead-activity customer-card-disclosure">
                  <summary>
                    <MessagesSquare className="customer-card-disclosure-icon" aria-hidden="true" />
                    <span>Avtaler og kundedialog</span>
                    <ChevronRight className="customer-card-chevron" aria-hidden="true" />
                  </summary>
                  <div className="customer-card-disclosure-content">
                    <CustomerOrders
                      role={project!.role}
                      projectId={projectId}
                      leadId={selected.id}
                      lead={selected}
                      demo={demo}
                      onOpenOrder={openOrder}
                      onAgreementChanged={agreementChanged}
                      inlineDetails
                      hideCreate
                    />
                  </div>
                </details>
                <details className="lead-activity customer-card-disclosure">
                  <summary>
                    <History className="customer-card-disclosure-icon" aria-hidden="true" />
                    <span>Aktivitetshistorikk</span>
                    <ChevronRight className="customer-card-chevron" aria-hidden="true" />
                  </summary>
                  <div className="customer-card-disclosure-content">
                    <LeadActivity
                      key={`${projectId}:${selected.id}`}
                      projectId={projectId}
                      leadId={selected.id}
                      demo={demo}
                    />
                  </div>
                </details>
              </>
            )}
          </div>
        )}
      </Dialog>
      <Dialog
        open={modal === 'pick-sale' || modal === 'pick-meeting'}
        onOpenChange={(open) => !open && setModal(null)}
        title="Velg kontakt"
        description={
          modal === 'pick-sale'
            ? 'Velg kunden du skal registrere avtalen på.'
            : 'Velg kunden du skal booke møtet med.'
        }
      >
        <div className="contact-picker">
          <label className="search-input">
            <Search size={16} />
            <input
              aria-label="Finn kontakt"
              value={pickQuery}
              placeholder="Bedrift eller kontaktperson"
              onChange={(e) => setPickQuery(e.target.value)}
            />
          </label>
          {candidates.map((l) => (
            <button
              key={l.id}
              onClick={() => {
                returnToLead.current = false
                setSelected(l)
                setModal(modal === 'pick-sale' ? 'sale' : 'meeting')
              }}
            >
              <span>
                <strong>{l.company}</strong>
                <small>{l.contact}</small>
              </span>
              <ChevronRight size={16} />
            </button>
          ))}
          {!candidates.length && <p>Ingen åpne leads samsvarer med søket.</p>}
        </div>
      </Dialog>
      <Dialog
        open={modal === 'sale'}
        onOpenChange={(open) => !open && closeRegistration()}
        title="Registrer avtale"
        description="Registrer nettsiden kunden har takket ja til, med avtalt pris."
      >
        {selected && (
          <AgreementForm
            projectId={projectId}
            demo={demo}
            leads={[selected]}
            initialLeadId={selected.id}
            onSaved={(order) => {
              agreementChanged()
              setModal(null)
              setSelected(null)
              setNotice('Avtale registrert. Kunden er markert som vunnet.')
              if (view !== 'queues') openOrder(order.id)
            }}
          />
        )}
      </Dialog>
      <RegistrationDialogs
        modal={modal}
        demo={demo}
        busy={busy}
        online={online}
        error={error}
        company={selected?.company}
        closers={closers}
        closeLead={() => setModal(null)}
        closeRegistration={closeRegistration}
        submitLead={submitLead}
        submitMeeting={submitMeeting}
      />
      <Dialog
        open={modal === 'help'}
        onOpenChange={(open) => !open && setModal(null)}
        title="Slik bruker du Nexflow"
        description="Ringelister, prosjekttilgang og demoløsningen."
      >
        <div className="help-copy">
          {project && (
            <div className="tour-help-actions">
              <Button onClick={() => replayTour(true)}>Start hele omvisningen</Button>
              <Button variant="outline" onClick={() => replayTour(false)}>
                Vis omvisning på denne siden
              </Button>
            </div>
          )}
          <p>
            Velg prosjekt, åpne et lead og start en samtale. Ringetillatelse kontrolleres på
            serveren før et ekte anrop.
          </p>
          <p>
            Demonstrasjonen har bare fiktive data. Den ringer ingen numre og sender ingen meldinger.
            Data nullstilles ved prosjektbytte eller oppdatering.
          </p>
          <p>
            Eksterne integrasjoner, full lønnsmotor og B2C-bekreftelser er fortsatt under utvikling.
            Ingen produksjonsutbetalinger er aktivert.
          </p>
        </div>
      </Dialog>
    </div>
  )
}
