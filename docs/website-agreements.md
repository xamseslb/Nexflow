# Nettsideavtaler

Selgeren registrerer et vunnet nettsideoppdrag under **Avtaler → Registrer avtale**, eller direkte fra kundekortet. Velg kunden, beskriv leveransen, oppgi avtalt pris og prisgrunnlag, og noter hvordan kunden bekreftet. Månedlig drift, neste oppfølging og internt notat er valgfrie.

Direkte registrering av en inngått avtale krever ingen produktkatalog eller godkjenningskø. For beregning før avtalen er inngått finnes nå en separat [intern kalkulator](customer-sales-workspace.md), med **Tjenester og priser** for leder/admin. Kalkulatoren oppretter bare utkast. Et booket møte registreres fortsatt under Møter; kunden kan takke ja uten å gå gjennom alle salgstrinnene først.

Avtalen lagres som bekreftet. Kunden får status solgt, og tilbakekalling og reservasjon ryddes bort. Kunden er fortsatt tilgjengelig i kunderegisteret, men skal ikke hentes som neste lead i en aktiv ringekø. Kundekort, oversikt og statistikk viser avtalen. En ansvarlig closer kan registrere «Avtale inngått» på et avsluttet møte uten et separat produktsalg.

Ved kansellering åpnes kunden igjen dersom ingen annen bekreftet/fullført avtale eller historisk salgsregistrering finnes. Fullførte leveranser beholder kundestatusen. Oppfølgingsfrist på avtalen vises i kalenderen.

Registreringen sender ingen melding eller bestilling til eksterne tjenester. Historiske produktbaserte salg og provisjoner bevares under **Salgsarkiv** og i de eksisterende salgsrapportene. Nye avtaler oppretter ikke kunstige provisjoner i dette arkivet. Aktivitetstallene og ledertavlen bruker antall inngåtte avtaler som salgsresultat.

## Implementasjon

`POST /api/v1/projects/{project_id}/agreements` lagrer forhandlede beløp i øre som frittstående ordrelinjer uten produktreferanse. Engangspris og månedlig drift vises separat. Tilgang, sperrede kunder, kvalitetskontroll, aktive prosjekter og idempotens følger eksisterende ordresikkerhet.

Den eksisterende databasens statusoverganger utføres i én transaksjon, med dokumentasjon i historikken. Bekreftede priser er låst av både API og database. Migrasjon **0014** synkroniserer kundestatus og tillater møteutfall basert på bekreftet avtale. Den oppdaterer også kunder med eksisterende bekreftede avtaler. Migrasjon og backend publiseres før frontend.

## Verifikasjon

- Backendtester dekker registrering uten produkter, prisgrunnlag, gjentatt innsending, dokumentasjon, tilgang og prisbeskyttelse.
- Nettlesertestene kontrollerer at produktmenyen er borte, registrerer avtaler fra lead og kundekort, følger kundestatus og statistikk og kansellerer avtalen på PC og mobil.
- Testene bruker testdatabase og demonstrasjon; ingen kundeavtaler opprettes i produksjon.
