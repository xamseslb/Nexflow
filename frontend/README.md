# Frontend: hvor finner jeg hva?

React + TypeScript + Vite. Start fra prosjektroten med `npm run dev`.
[Hovedveiledningen](../README.md) beskriver miljøoppsettet.

## Innganger og delt tilstand

| Fil/mappe | Ansvar |
| --- | --- |
| [src/main.tsx](src/main.tsx) | Monterer React, laster CSS i bestemt rekkefølge og registrerer service worker. |
| [src/App.tsx](src/App.tsx) | Sesjon, aktivt prosjekt, navigasjon, delte lister og registreringsdialoger. Søk `SEKSJON`. |
| [src/lib/api.ts](src/lib/api.ts) | Autentiserte API-kall med `cache: no-store` og brukervennlige feil. |
| [src/lib/crmTypes.ts](src/lib/crmTypes.ts) | Delte typer for grunnregistreringene. |
| [src/lib/navigation.ts](src/lib/navigation.ts) | Menygrupper, visningsnavn og beskrivelser. |
| [src/lib/projectRecords.ts](src/lib/projectRecords.ts) | Samlet lasting av prosjektets grunnregistre. |
| [src/demo/workspace.ts](src/demo/workspace.ts) | Fiktive data. Endringer her endrer bare demoen. |

## Funksjonsområder

| Oppgave | Filer å åpne |
| --- | --- |
| Oversikt | `ConsoleOverview.tsx`, `DayFollowUp.tsx`, `activity/SalesDayActivity.tsx` |
| Ringeliste og samtalegrunnlag | `LeadListPanel.tsx`, `LeadBrief.tsx`, `PhoneAvailability.tsx`, `lib/leadBrief.ts` |
| Ringekø, flytting og samtaleutfall | `CallQueues.tsx`, `lib/callQueues.ts`, `CallHistory.tsx` |
| Kunderegister og kundekort | `CustomerWorkspace.tsx`, `CustomerDialogue.tsx`, lead-dialogen i `App.tsx` |
| Bedriftsfakta og telefonkilder | `BusinessFacts.tsx`, `WebsitePhones.tsx` |
| Oppgaver og historikk | `FollowUps.tsx`, `CustomerDialogue.tsx` |
| Møtebooking og utfall | `RegistrationDialogs.tsx`, `MeetingActions.tsx`, `submitMeeting` i `App.tsx` |
| Nettsideavtaler og dialog | `commerce/AgreementForm.tsx`, `OrdersWorkspace.tsx`, `OrderDetail.tsx`, `OrderConversation.tsx` |
| Kalender og personlig statistikk | `activity/ActivityCalendar.tsx`, `PersonalStatistics.tsx`, `dates.ts` |
| Rapporter og salgsarkiv | `Reports.tsx`, `SalesPortfolio.tsx`, `PortfolioActivity.tsx`, `SaleDocuments.tsx` |
| Finn bedrifter | `CompanyDiscovery.tsx` |
| Medlemskap og prosjektinnstillinger | `ProjectAccess.tsx`, `ProjectSettings.tsx` |
| Innlogging, passord og omvisning | `Login.tsx`, `PasswordSetup.tsx`, `WorkspaceTour.tsx`, `workspaceTourSteps.ts` |
| Tema og innstillinger | `WorkspaceSettings.tsx`, `lib/useAppearance.ts`, `theme.css` |

Komponentnavn i tabellen er under `src/components/` med mindre annet er angitt.
`commerce/OrderForm.tsx` og `ProductCatalog.tsx` tilhører den eldre produktflyten.
De er beholdt, men **Produkter** og **Samtaler innboks** er ikke menypunkter i
den nåværende nettsidesalgsflyten.

## Lasting og prosjektbytte

`App.tsx` eier grunnlistene. Funksjonsområder kan hente egne detaljer. Et
prosjektbytte må nullstille utvalg og hindre at et sent svar fra forrige prosjekt
vises. Kundekort og kunderegister deler `CustomerDialogue`; revisjonsnummeret
oppdaterer notater og oppgaver etter lagring. Nøkler med prosjekt-/lead-ID
sørger for at skjemaer ikke følger feil kunde.

`lib/commerce.ts` og `lib/callQueues.ts` inneholder både API-adapter og separat
demotilstand. Demo skal aldri være en reservevei som skriver ekte kundedata.

## CSS og UI

Globale stilark lastes i denne rekkefølgen i `main.tsx`:
`index.css` → `design.css` → `workspace.css` → `console.css` → `nexflow.css`
→ `reporting.css` → `theme.css`. Rekkefølgen har betydning for eksisterende
overstyringer. Komponenter importerer også sine egne stilark.

Bruk `--text`, `--muted`, `--surface`, `--surface-raised`, `--border` og de
semantiske statusfargene fra `theme.css`. Delte knapper/dialoger ligger under
`components/ui/`. Behold tilgjengelige etiketter, tastaturnavigasjon og
fokusmarkering når visningene endres.

## Kommandoer fra prosjektroten

```powershell
npm run check:format:frontend
npm run build
npm run test:e2e --workspace frontend -- tests/customer-dialogue.spec.ts --workers=2
npm run test:e2e
npm run test:pwa --workspace frontend
```

Se [testing](../docs/testing.md) for nettleserinstallasjon, testporter og demo/API-dekning.
`dist/`, Playwright-resultater og service worker er generert utdata og skal ikke
redigeres som kildekode.
