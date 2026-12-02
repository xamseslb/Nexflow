# Backend: moduler og ansvar

FastAPI + SQLAlchemy + PostgreSQL. [Oppstart](../README.md) og
[driftsveiledning](../docs/drift.md) beskriver miljøvariabler og databaseroller.

## Innganger

- API: `python -m uvicorn app.main:app --reload --port 8000` fra `backend/`.
- Worker: `python -m app.worker --batch --discover --max-jobs 20 --max-seconds 120`.
- Migrasjoner: `python -m alembic upgrade head` med `MIGRATION_DATABASE_URL`.

Worker-kommandoen kan opprette og oppdatere leads. Bruk en utviklingsdatabase
for lokale forsøk, med den begrensede worker-rollen.

## Modulkart

| Område | Moduler i `app/` |
| --- | --- |
| Oppstart og sikker konfigurasjon | `main.py`, `config.py`, `deployment.py` |
| Identitet, transaksjon og tilgang | `auth.py`, `db.py`, `project_access.py` |
| Prosjekter og medlemskap | `api.py`, `management.py` |
| Leads og kundekort | `leads.py`, `customer.py` |
| Samtaler og ringekøer | `calls.py`, `call_lists.py` |
| Møter | `booking.py`, `meeting_workflow.py` |
| Oppfølging og aktivitetshistorikk | `workspace.py` |
| Rapporter, kalender og statistikk | `reporting.py`, `activity_insights.py`, rapportdelen av `workspace.py` |
| Nettsideavtaler og eldre ordre | `commerce.py`, `commerce_models.py`, `commerce_schemas.py` |
| Eldre salg og godkjenning | `sales.py`, økonomiregler i `domain.py` |
| Bedriftsimport | `discovery.py`, `discovery_import.py`, `worker.py` |
| Registeroppslag og nettsidescraping | `company_registry.py`, `company_site.py`, `company_phone.py` |
| Grunnmodeller og inndata | `models.py`, `schemas.py` |

Rutene registreres eksplisitt i `main.py`. Store moduler har `SEKSJON`-kommentarer
ved grensene mellom API, hjelpere og arbeidsflyter. Importstiene er stabile;
modulene er ordnet etter ansvar uten at alle rutere samles i én generisk fil.

## Ett API-kall

```text
Authorization-header
  → auth.identity: signatur, issuer, audience og bruker-ID
  → db.session: transaksjon, hub_api og lokale JWT-claims
  → project_access / lead_for: prosjekt, rolle og kundetilgang
  → funksjonsrute: validering, eventuelle låser, endring og audit
  → PostgreSQL: constraints, triggers og RLS
  → commit før respons
```

En funksjon som får `db: Session = Db`, deltar i den eksisterende
forespørselstransaksjonen. Flere funksjoner kan derfor brukes sammen atomisk,
som ved registrering av en direkte avtale og tilhørende statusjournal.

## Tre forskjellige databaseforbindelser

| Miljøvariabel | Bruk |
| --- | --- |
| `DATABASE_URL` | Begrenset API-login som kan gå inn i `hub_api`. |
| `WORKER_DATABASE_URL` | Begrenset bakgrunnsjobb som kan gå inn i `hub_worker`. |
| `MIGRATION_DATABASE_URL` | Administrativ forbindelse for Alembic. Skal ikke brukes som API-login. |

RLS og grants er del av funksjonaliteten. Endringer må vurderes mot både
[modeller](app/models.py) og [migrasjoner](migrations/README.md).

## Tester

Kjør fra prosjektroten med Python-miljøet aktivert:

```powershell
python -m ruff format --check backend
python -m ruff check --select F821 backend
python -m pytest backend/tests -q
```

Uten `TEST_DATABASE_URL` blir databasetestene hoppet over. Se
[testveiledningen](../docs/testing.md) for et komplett oppsett og hvilke tester
som hører til hver arbeidsflyt. Bruk aldri kundens database som testdatabase.
