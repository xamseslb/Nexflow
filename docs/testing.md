# Testing og verifikasjon

Kommandoene under kjøres fra prosjektroten, bortsett fra Alembic-kommandoer.
Installer avhengighetene som beskrevet i [README](../README.md).
[CI-filen](../.github/workflows/ci.yml) er den kjørbare referansen for hele sjekken.

## Frontend

```powershell
npm run check:format:frontend
npm run build
npm run test:e2e
npm run test:pwa --workspace frontend
```

Playwright bruker Edge lokalt som standard. For Chromium, sett
`$env:PLAYWRIGHT_BROWSER='chromium'` og kjør `npx playwright install chromium`
fra `frontend/`. CI installerer også nettleserens Linux-avhengigheter.

`playwright.config.ts` starter en egen Vite-server på **5187** og bruker
testkonfigurasjon. Ikke start en konkurrerende server på denne porten.
Testprosjektene er skrivebord og emulert iPhone; dette er ikke en fysisk
iOS/Safari-test. PWA-testen har egen konfigurasjon og trenger ferdig `dist/`.

Eksempel på avgrenset test ved kundekortendringer:

```powershell
npm run test:e2e --workspace frontend -- tests/customer-dialogue.spec.ts --workers=2
```

Demo-tester verifiserer brukerflyt og layout; tester med mockede API-svar
verifiserer klientens håndtering av kontrakter og feil. Backend-/databasetester
må også kjøres når en endring berører lagring eller rettigheter.

## Backend og disponibel PostgreSQL

Med Python-miljøet aktivert:

```powershell
python -m ruff format --check backend
python -m ruff check --select F821 backend
python -m pytest backend/tests -q
```

For full dekning trenger du en egen disponibel PostgreSQL-database og disse
stegene, i samme rekkefølge som CI:

1. Kjør `backend/tests/bootstrap_postgres.sql` med administrator på testdatabasen.
2. Sett `MIGRATION_DATABASE_URL` til denne testdatabasen og kjør
   `python -m alembic upgrade head` fra `backend/`.
3. Sett `TEST_DATABASE_URL` til samme database og kjør Pytest fra prosjektroten.

Bruk lokale testverdier; ikke kopier produksjonshemmeligheter inn i tester.
Testene kan opprette/slette data og skifte databaseroller. Hvis databasevariabelen
mangler, blir integrasjonstester hoppet over. Et slikt resultat er ikke full
verifikasjon av tilgangskontroll eller samtidighet.

## Finn testen som hører til endringen

| Arbeidsflyt | Relevante tester |
| --- | --- |
| Scraper og registerdata | `backend/tests/test_enrichment.py`, `test_website_phones.py` |
| Import, kvote og worker | `backend/tests/test_discovery.py`, `test_worker_batch.py` |
| Kø, reservasjon og tildeling | `backend/tests/test_call_lists.py`, `test_queue_http.py` |
| Kundenotater og kundeprofil | `backend/tests/test_customer.py`, `frontend/tests/customer-dialogue.spec.ts` |
| Oppfølging og rapporter | `backend/tests/test_follow_ups.py`, `test_postgres.py`, `frontend/tests/reporting.spec.ts` |
| Andre arbeidsområder | Søk filnavn under `backend/tests/` og `frontend/tests/`, og følg API-ruten/komponenten. |

Når en feil rettes, test at feilen faktisk ville oppstått før rettingen. Ved
ren dokumentasjon eller kommentarer er en sammenligning av kode og bygg mer
treffsikker enn nye tester som bare gjentar implementasjonen.

## Visuell kontroll

Ved UI-endringer: kontroller mørkt og lyst tema, smal mobilbredde,
tastaturfokus, åpne/lukkede seksjoner og tomme/lastende/feiltilstander.
Gjør skriveprøver i demo eller en testdatabase. På kundelenken skal en kontroll
ikke etterlate oppdiktede notater, møter eller avtaler hos reelle kunder.
