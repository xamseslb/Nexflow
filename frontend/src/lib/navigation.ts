// Navn, grupper og beskrivelser for navigasjonen.
// App.tsx filtrerer hvilke valg rollen ser; API-et håndhever de reelle rettighetene.

import {
  Phone,
  Wallet,
  CalendarDays,
  LayoutDashboard,
  BriefcaseBusiness,
  Search,
  ListTodo,
  BarChart3,
  ClipboardList,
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
  | 'calendar'
  | 'statistics'
  | 'map'
  | 'settings'
  | 'team-meetings'

// This order is shared by the sidebar and the tour after filtering pages by project role.
export const navigation: { id: View; label: string; icon: typeof Phone }[] = [
  { id: 'overview', label: 'Oversikt', icon: LayoutDashboard },
  { id: 'statistics', label: 'Min statistikk', icon: ChartNoAxesCombined },
  { id: 'leads', label: 'Ringeliste', icon: Phone },
  { id: 'queues', label: 'Ringekøer', icon: Phone },
  { id: 'customers', label: 'Kunder', icon: BriefcaseBusiness },
  { id: 'map', label: 'Kart', icon: MapPin },
  { id: 'orders', label: 'Avtaler', icon: ClipboardList },
  { id: 'products', label: 'Tjenester og priser', icon: ClipboardList },
  { id: 'calendar', label: 'Kalender', icon: CalendarDays },
  { id: 'discovery', label: 'Finn bedrifter', icon: Search },
  { id: 'meetings', label: 'Møter', icon: CalendarDays },
  { id: 'team-meetings', label: 'Teammøter', icon: CalendarDays },
  { id: 'sales', label: 'Salgsarkiv', icon: Wallet },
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
  calendar: 'Tilbakekallinger, møter og oppfølging i én kalender.',
  products: 'Administrer pakker, vedlikeholdspriser og betalingsmåter.',
  discovery: 'Finn nye bedrifter i Oslo og fyll Cold-køen automatisk.',
  meetings: 'Bookede møter og kvalifisering for gjeldende prosjekt.',
  'team-meetings': 'Interne møter for prosjektets medarbeidere.',
  sales: 'Historiske produktbaserte salg. Registrer nye nettsideavtaler under Avtaler.',
  projects: 'Prosjekter, tilgang og fordeling av arbeidet.',
  tasks: 'Planlegg neste steg og følg opp kontaktene i tide.',
  reports:
    'Historiske produktbaserte salg og fordelinger. Nye nettsideavtaler finnes under Avtaler.',
  settings: 'Tilpass arbeidsflaten og se hvilke tjenester som er tilkoblet.',
}
