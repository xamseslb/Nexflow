# Nettsideavtaler

Selgeren registrerer et avtaleforslag under **Avtaler → Registrer avtale**, eller direkte fra kundekortet. Velg kunden, beskriv leveransen, oppgi pris og prisgrunnlag, og noter kundens svar. Månedlig drift, neste oppfølging og internt notat er valgfrie. **Send til lederkontroll** lagrer et utkast; det gjør ikke kunden til solgt.

Produktfri registrering krever ingen produktkatalog, men nye ordre krever lederkontroll. For prisberegning finnes en separat [intern kalkulator](customer-sales-workspace.md), med **Tjenester og priser** for leder/admin. Kalkulatoren oppretter også utkast. Et booket møte registreres fortsatt under Møter.

Lederen åpner utkastet og dokumenterer kontroll av tjenester, pris og selgerens grunnlag. Dette er intern godkjenning, separat fra kundens signatur. Endring av prislinjer nullstiller kontrollen. BankID er ennå ikke koblet til, så nye ordre kan ikke manuelt merkes kundebekreftet eller fullført. Se [avklaringer og signeringsgrense](customer-decisions.md).

Historiske avtaler fra før migrasjon 0018 beholder tidligere livssyklus: bekreftet avtale setter kunden til solgt og avslutter aktiv tilbakekalling/reservasjon. De fremstilles ikke som BankID-signerte. En ansvarlig closer kan fortsatt registrere avtaleutfall på et møte basert på en slik historisk bekreftet avtale.

Ved kansellering åpnes kunden igjen dersom ingen annen bekreftet/fullført avtale eller historisk salgsregistrering finnes. Fullførte leveranser beholder kundestatusen. Oppfølgingsfrist på avtalen vises i kalenderen.

Registreringen sender ingen melding eller bestilling til eksterne tjenester. Historiske produktbaserte salg og provisjoner bevares under **Salgsarkiv** og i de eksisterende salgsrapportene. Nye avtaler oppretter ikke kunstige provisjoner i dette arkivet. Aktivitetstallene og ledertavlen bruker antall inngåtte avtaler som salgsresultat.

## Implementasjon

`POST /api/v1/projects/{project_id}/agreements` lagrer forhandlede beløp i øre som frittstående ordrelinjer uten produktreferanse. Engangspris og månedlig drift vises separat. Tilgang, sperrede kunder, kvalitetskontroll, aktive prosjekter og idempotens følger eksisterende ordresikkerhet.

Nye registreringer får `review_required=true`. `POST /orders/{id}/review` er bare tilgjengelig for leder/admin og bruker versjonskontroll. API og databasetrigger sperrer bekreftelse uten signeringsintegrasjon. Migrasjon **0018** innfører kontrollkravet; **0014** beholder synkronisering for historisk bekreftede avtaler. Migrasjon og backend publiseres før frontend.

## Verifikasjon

- Backendtester dekker registrering uten produkter, prisgrunnlag, gjentatt innsending, dokumentasjon, tilgang og prisbeskyttelse.
- Nettlesertestene registrerer produktfrie utkast, godkjenner internt og kontrollerer at kundesignering fortsatt gjenstår på PC og mobil. Historiske ordre har egne regresjonstester.
- Testene bruker testdatabase og demonstrasjon; ingen kundeavtaler opprettes i produksjon.
