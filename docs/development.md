# Utviklerguide

Denne guiden beskriver dagens kildekode. Start med [lokal oppstart](../README.md),
åpne demonstrasjonen og følg én kundereise før du endrer en modul.

## Første gjennomgang

1. Åpne et lead fra **Ringeliste**. Se telefon, kort sammendrag og bedriftskilder.
2. Åpne **Ny oppfølging**, lagre et kundenotat og prøv **Book møte** i demoen.
3. Prøv **Registrer avtale**. Det er en landet nettsideavtale uten krav om produkt.
4. Finn samme kunde i **Kunder**. Notater, oppfølging og avtaler følger lead-ID-en.
5. Les [App.tsx](../frontend/src/App.tsx), [API-klienten](../frontend/src/lib/api.ts)
   og én tilhørende backend-rute. Se [frontendkart](../frontend/README.md) og
   [backendkart](../backend/README.md) for resten.

Demoen er fiktiv og minnebasert. At en flyt fungerer i demoen, beviser ikke at
database, innlogging eller rettigheter er korrekt konfigurert.

## Mappestruktur

```text
Nexflow/
├── frontend/
│   ├── src/
│   │   ├── App.tsx              Sesjon, prosjekt og sammensetting av arbeidsflaten
│   │   ├── main.tsx             Oppstart, stilrekkefølge og PWA-registrering
│   │   ├── components/          Funksjonsvisninger og delte kundekomponenter
│   │   │   ├── activity/        Kalender og statistikk
│   │   │   ├── commerce/        Avtaler, eldre ordre og dialogjournal
│   │   │   └── ui/              Felles knapp og dialog
│   │   ├── lib/                 Typer, API-adaptere og presentasjonshjelpere
│   │   └── demo/                Fiktive grunnlagsdata
│   ├── tests/                  Playwright: skrivebord, emulert mobil og PWA
│   ├── scripts/                Generering av service worker etter Vite-bygg
│   └── public/                 Ikoner, manifest og hostingregler
├── backend/
│   ├── app/                    FastAPI-rutere, modeller, domeneregler og worker
│   │   └── data/               Bransjevalg brukt av bedriftssøk
│   ├── migrations/             Alembic-revisjoner og SQL brukt av migrasjoner
│   └── tests/                  Domenetester, HTTP-tester og PostgreSQL/RLS-tester
├── docs/                       Funksjonsforklaringer, drift og historiske revisjoner
└── .github/workflows/           CI og periodisk bedriftsinnhenting
```

Filnavn og importstier er beholdt i dokumentasjonsoppryddingen. De er allerede
brukt av ruteregistrering, tester, bygg og driftsoppsett. Store filer har søkbare
`SEKSJON`-kommentarer som gjør det mulig å finne ansvar uten å flytte kode.

## Begrepene i grensesnittet og koden

| I grensesnittet | I koden | Betydning |
| --- | --- | --- |
| Lead / kundekort / kunde | `Lead`, `lead_id` | Samme kundeidentitet gjennom salgsprosessen. |
| Ringekø | `CallList` | Gruppe leads med kategori og eventuell ansvarlig selger. |
| Ring tilbake | `Lead.callback_at` | Tilbakekalling knyttet til leadets status. |
| Oppfølging | `FollowUp` | Intern oppgave med frist, ansvarlig og status. |
| Møte | `Meeting` | Booket tidsrom med closer og senere møteutfall. |
| Avtaler | `Order`, `AgreementCreate` | Landede nettsideavtaler bruker den eksisterende ordremodellen. |
| Salgsarkiv | `Sale` | Eldre salgsregistrering med fordeling og godkjenning. |
| Kundenotat | `CustomerNote` | Notat på kunden, uavhengig av en bestemt avtale. |
| Avtaledialog | `OrderMessage` | Manuelt registrert notat/kundesvar på én avtale. |

`Order` og `Sale` må ikke behandles som samme registrering. En avtale oppretter
ikke automatisk et godkjent salg eller en utbetaling. Produkt- og innboksrutene
kan fortsatt finnes for kompatibilitet selv om menyen ikke viser dem.

## Følg en handling gjennom systemet

### Kundenotat

`CustomerDialogue.tsx` → `request()` → `POST /projects/{id}/customers/{lead}/notes`
→ `customer.py` → `CustomerNote` + audit → commit → oppdatering av begge visningene.

Skjemaet bruker en idempotensnøkkel. Gjentatt levering av samme notat skal gi
samme resultat; samme nøkkel med annet innhold avvises. Notater legges til i
historikken, de redigeres ikke gjennom dette API-et. Se [kundenotater](customer-dialogue.md).

### Oppfølging og møte

Oppfølging går gjennom `workspace.py`, møtebooking gjennom `booking.py`.
Kalenderen i `activity_insights.py` samler disse og tilbakekallinger som ulike
hendelsestyper. Tittelen på en oppgave avgjør ikke hvilken type den er.

Selger/booker/closer kan opprette egne oppgaver innenfor sin tilgang. Leder og
administrator kan tildele andre aktive medarbeidere som har tilgang til leadet.
Oppfølging fra kundekortet bruker innlogget bruker som ansvarlig.

### Landet nettsideavtale

`AgreementForm.tsx` → `commerceRequest()` → `/agreements` → `persist_order()`
→ `Order` og statusjournal i én transaksjon. Engangsbeløp og månedlig beløp
lagres i egne linjer. Avtalen registreres med bekreftelsesgrunnlag; ingen
SMS/e-post sendes av denne handlingen. Se [nettsideavtaler](website-agreements.md).

### Bedriftsinnhenting / scraper

1. `discovery.py` lagrer lederens bransjevalg og valgt Cold-kø.
2. `worker.py` kjører `run_discovery_once()` fra `discovery_import.py`.
3. Importen henter en side fra Brønnøysundregistrene, sjekker avgrensning,
   duplikater og norsk dagskvote, og lagrer leads og berikelsesjobber.
4. `worker.run_once()` behandler en jobb og kaller `company_registry.company_data()`.
5. `company_site.website_data()` leser registrert nettsted og avgrensede kontaktlenker.
6. `company_phone.contacts()` trekker ut telefonnumre med kilde og eventuell rolle/person.
7. `Lead.enrichment` lagres. `public_facts()` avgrenser hva API-et eksponerer.
8. `leadBrief.ts` gjør de lagrede faktaene korte nok til samtalevisningen.

Dette er en begrenset HTML-leser, ikke en nettleser som kjører nettstedets
JavaScript. Sammendraget velger tekst fra siden; det er ikke et språkmodellkall.
`company_site.py` har kontroll av offentlige IP-adresser, redirect, robots.txt,
størrelse og samlet tidsbudsjett. Telefonkandidater er ikke automatisk
ringetillatelse eller en sikkert identifisert kontaktperson.

## Regler det er viktig å forstå før endringer

| Område | Hvorfor og hvor |
| --- | --- |
| Tilgang | JWT bekrefter identitet i `auth.py`; rolle/medlemskap sjekkes i `project_access.py`; PostgreSQL RLS avgrenser rader. |
| Transaksjon | `db.session` setter rolle og claims lokalt i transaksjonen. Pooled forbindelser gjenbrukes av andre brukere. |
| Commit | `Db = Depends(session, scope="function")` avslutter transaksjonen før HTTP-suksess. Unngå egne commits midt i en ruteflyt. |
| Samtidighet | Reservasjoner, køflytting, idempotens og statusoverganger bruker låser/unikhet/versjoner. Kommentarene ved låsene forklarer sammenhengen. |
| Penger | Heltall i øre; delingsregler i basispunkter. Prisgrunnlag og regelversjon beholdes historisk. Betalingsintervaller vises hver for seg. |
| Tid | ISO-tidspunkter med tidssone til API-et. Norske kalendergrenser følger `Europe/Oslo`; bruk `activity/dates.ts` for lokale datofelt. |
| Prosjektbytte | Avbryt eller ignorer gamle forespørsler. Et sent svar skal ikke fylle den nye kundens/prosjektets visning. |
| Demo | Fiktive data skal ikke sendes til produksjons-API-et. Demoen er ikke autoritativ for tilgang eller økonomi. |
| PWA | Kun statiske filer caches. API-data og skrivehandlinger skal ikke bli en offline-kø. |

## Hvordan vi organiserer ny kode

- Legg visningskode i komponenten for funksjonsområdet. Bruk `lib/` til delte
  kontrakter og API-adaptere, og `components/ui/` til generelle UI-byggesteiner.
- `App.tsx` eier sammensetting og delt tilstand. Nye domeneregler hører ikke
  hjemme i denne filen. Bevar rekkefølgen på hooks når du flytter kode.
- Legg backend-regler i funksjonsmodulen som eier handlingen. Rene beregninger
  kan ligge i en liten hjelper som kan testes uten HTTP eller database.
- Oppdater Pydantic-skjema, responsformat og TypeScript-type sammen ved
  kontraktendringer. Ikke bruk en type-cast som erstatning for validering.
- Nye databaseendringer får en ny Alembic-revisjon. Kontroller også RLS,
  grants, fremmednøkler og migrering av eksisterende data.
- Bruk eksisterende fargetokens og komponentstilark. Globale CSS-lag må ikke
  omorganiseres uten visuell kontroll i begge temaer og på mobil.
- Forklar ansvar ved filstart og vanskelige beslutninger ved koden. Kommentarer
  skal hjelpe leseren å forstå årsaken, kontrakten eller risikoen, og oppdateres
  samtidig med regelen de beskriver.

## Før levering

Følg [testveiledningen](testing.md). En strukturendring skal ikke samtidig
endre API-kontrakter, rettigheter, statusverdier, beregningsregler eller synlig
arbeidsflyt. Beskriv eventuelle nødvendige funksjonsendringer separat.

Dokumentasjons- og kommentarendringer trenger normalt ingen utrulling til
Netlify eller Render. Kildekoden leveres gjennom en kontrollert pull request.
Se [drift](drift.md) når det faktisk er endringer som skal rulles ut.
