# Databaseskjema og migrasjoner

`versions/` er Alembics ordnede historikk. `env.py` leser
`MIGRATION_DATABASE_URL` og registrerer både grunnmodellene og commerce-modellene.
SQL-filer i denne mappen brukes av enkelte revisjoner; søk etter filnavnet i
`versions/` før du vurderer dem som ubrukte eller selvstendige installasjonsskript.

## Ved en ny databaseendring

1. Lag en ny revisjon med riktig `down_revision`. Allerede utrullede revisjoner
   er historikk og skal ikke omskrives for å endre et eksisterende miljø.
2. Oppdater SQLAlchemy-modeller og vurder eksisterende rader og standardverdier.
3. Kontroller sammensatte fremmednøkler, unikhet, RLS, grants og eventuelle triggers.
4. Kjør oppgradering og PostgreSQL-testene på en disponibel database.
5. Beskriv utrullingsrekkefølge og eventuell datamigrering i PR-en.

Fra `backend/` med eget utviklingsmiljø konfigurert:

```powershell
python -m alembic current
python -m alembic heads
python -m alembic upgrade head
```

RLS-reglene er ikke fullt representert av SQLAlchemy-modellene. Autogenerert
migrasjon må gjennomgås; ikke fjern funksjoner eller triggers bare fordi de
ikke finnes som Python-klasser. Se [arkitektur](../../docs/architecture.md)
og [drift](../../docs/drift.md) for tilgangsmodellen.
