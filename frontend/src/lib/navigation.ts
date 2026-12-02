import {
  Phone,
  CalendarDays,
  LayoutDashboard,
  Wallet,
  BriefcaseBusiness,
  Search,
  ListTodo,
  BarChart3,
  Package,
  ClipboardList,
  MessagesSquare,
  MapPin,
  Settings2,
  ChartNoAxesCombined,
} from 'lucide-react'

export type View =
  | 'overview'
  | 'leads'
  | 'meetings'
  | 'sales'
  | 'projects'
  | 'reports'
  | 'tasks'
  | 'queues'
  | 'customers'
  | 'discovery'
  | 'orders'
  | 'products'
  | 'inbox'
  | 'calendar'
  | 'statistics'
  | 'map'
  | 'settings'

// This order is shared by the sidebar and the tour after filtering pages by project role.
export const navigation: { id: View; label: string; icon: typeof Phone }[] = [
  { id: 'overview', label: 'Oversikt', icon: LayoutDashboard },
  { id: 'statistics', label: 'Min statistikk', icon: ChartNoAxesCombined },
  { id: 'leads', label: 'Ringeliste', icon: Phone },
  { id: 'queues', label: 'Ringekøer', icon: Phone },
  { id: 'customers', label: 'Kunder', icon: BriefcaseBusiness },
  { id: 'map', label: 'Kart', icon: MapPin },
  { id: 'orders', label: 'Avtaler', icon: ClipboardList },
  { id: 'inbox', label: 'Samtaler innboks', icon: MessagesSquare },
  { id: 'calendar', label: 'Kalender', icon: CalendarDays },
  { id: 'products', label: 'Produkter', icon: Package },
  { id: 'discovery', label: 'Finn bedrifter', icon: Search },
  { id: 'meetings', label: 'Møter', icon: CalendarDays },
  { id: 'sales', label: 'Salg og opptjening', icon: Wallet },
  { id: 'projects', label: 'Prosjekter', icon: BriefcaseBusiness },
  { id: 'tasks', label: 'Oppfølging', icon: ListTodo },
  { id: 'reports', label: 'Rapporter', icon: BarChart3 },
  { id: 'settings', label: 'Innstillinger', icon: Settings2 },
]

export const descriptions: Record<View, string> = {
  overview: 'Aktivitet og neste steg i prosjektet.',
  statistics: 'Dine resultater, registrert aktivitet og utvikling over tid.',
  leads: 'Søk, prioriter og følg opp kontaktene i prosjektet.',
  queues: 'Velg en ringeliste og arbeid gjennom kontaktene i rekkefølge.',
  customers: 'Kontaktinformasjon, salgsfremdrift og historikk.',
  map: 'Finn kundene geografisk og åpne riktig kundekort.',
  orders: 'Kunder dere har landet, avtalt nettside, pris og neste steg.',
  inbox: 'Tilbud, notater og registrerte kundesvar samlet per ordre.',
  calendar: 'Tilbakekallinger, møter og oppfølging i én kalender.',
  products: 'Valgfrie prispakker. Nettsideavtaler kan registreres direkte uten produkter.',
  discovery: 'Finn nye bedrifter i Oslo og fyll Cold-køen automatisk.',
  meetings: 'Bookede møter og kvalifisering for gjeldende prosjekt.',
  sales: 'Følg salgene og opptjeningen din, hele veien.',
  projects: 'Prosjekter, tilgang og fordeling av arbeidet.',
  tasks: 'Planlegg neste steg og følg opp kontaktene i tide.',
  reports: 'Aktivitet, salgsutvikling og fordeling i prosjektet.',
  settings: 'Tilpass arbeidsflaten og se hvilke tjenester som er tilkoblet.',
}
