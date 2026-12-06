# Nettsideavtaler

Selgeren registrerer et avtaleforslag under **Avtaler → Registrer avtale**, eller direkte fra kundekortet. Velg kunden, beskriv leveransen, oppgi pris og prisgrunnlag, og noter kundens svar. Månedlig drift, neste oppfølging og internt notat er valgfrie. **Send til lederkontroll** lagrer et utkast; det gjør ikke kunden til solgt.

Produktfri registrering krever ingen produktkatalog, men nye ordre krever lederkontroll. For standardleveranser bruker selgeren **Legg inn bestilling → Velg nettsidepakke**. Leder/admin administrerer pakkene under **Tjenester og priser**. Pakkevalg oppretter også utkast. Et booket møte registreres fortsatt under Møter.

Lederen åpner utkastet og dokumenterer kontroll av tjenester, pris og selgerens grunnlag. Dette er intern godkjenning, separat fra kundens signatur. Endring av prislinjer nullstiller kontrollen. BankID er ennå ikke koblet til, så nye ordre kan ikke manuelt merkes kundebekreftet eller fullført. Se [avklaringer og signeringsgrense](customer-decisions.md).

Historiske avtaler fra før migrasjon 0018 beholder tidligere livssyklus: bekreftet avtale setter kunden til solgt og avslutter aktiv tilbakekalling/reservasjon. De fremstilles ikke som BankID-signerte. En ansvarlig closer kan fortsatt registrere avtaleutfall på et møte basert på en slik historisk bekreftet avtale.

Ved kansellering åpnes kunden igjen dersom ingen annen bekreftet/fullført avtale eller historisk salgsregistrering finnes. Fullførte leveranser beholder kundestatusen. Oppfølgingsfrist på avtalen vises i kalenderen.

Registreringen sender ingen melding eller bestilling til eksterne tjenester. Historiske produktbaserte salg og provisjoner bevares under **Salgsarkiv** og i de eksisterende salgsrapportene. Nye avtaler oppretter ikke kunstige provisjoner i dette arkivet. Aktivitetstallene og ledertavlen bruker antall inngåtte avtaler som salgsresultat.

## Implementasjon

`POST /api/v1/projects/{project_id}/agreements` lagrer forhandlede beløp i øre som frittstående ordrelinjer uten produktreferanse. Engangspris og månedlig drift vises separat. Tilgang, sperrede kunder, kvalitetskontroll, aktive prosjekter og idempotens følger eksisterende ordresikkerhet.

Nye registreringer får `review_required=true`. `POST /orders/{id}/review` er bare tilgjengelig for leder/admin og bruker versjonskontroll. API og databasetrigger sperrer bekreftelse uten signeringsintegrasjon. Migrasjon **0018** innfører kontrollkravet; **0014** beholder synkronisering for historisk bekreftede avtaler. Migrasjon og backend publiseres før frontend.

## Verifikasjon

### Delbetaling uten påslag

Leder oppretter en **Nettsidepakke med vedlikehold**, med nettsidens totalpris, fast månedlig vedlikehold og de tillatte betalingsperiodene. Full betaling er alltid tilgjengelig; lederen kan tillate 6, 12 og 24 måneder. Selgeren velger én pakke og én betalingsmåte. Kortene viser ferdige månedspriser inkludert vedlikehold, og betalingsoversikten viser videre vedlikehold etter siste avdrag. Prisgrunnlag (inkl./ekskl. mva.) vises eksplisitt.

Eksempel: 30 000 kr nettside + 499 kr/mnd. vedlikehold gir 5 499 kr/mnd. over 6 måneder, 2 999 over 12, eller 1 749 over 24. Etterpå gjenstår 499 kr/mnd. Full betaling viser 30 000 kr og separat 499 kr/mnd. Ingen renter eller påslag legges til.

Migrasjon **0021** utvider katalogen med `is_package`, `maintenance_price_ore` og `payment_terms`. Eksisterende tjenester konverteres ikke. `snapshot_items` validerer tillatt betalingsmåte og kopierer pakken til to prislinjer: `component=website` (engangsbeløp) og eventuelt `component=maintenance` (månedlig). Backend bestemmer begge beløpene. Selgere kan lese priser, men bare leder/admin kan opprette og endre katalogen. Historiske ordre og prisversjoner beholdes. Redigering av et pakkeutkast sender bare hovedlinjen tilbake; vedlikeholdet bygges fra katalogen på serveren. Demo følger samme linjeformat.

**Enkelttjeneste** i admin bevarer støtte for eksisterende tjenester og års-/månedsabonnement. Disse vises fortsatt i katalogen og historiske ordre, men selgerens nye pakkevelger viser bare nettsidepakker.

### Rabatt på nettsidepakker

Selgeren kan velge ingen rabatt, et hurtigvalg eller en hel prosent fra 5 til 99 på nettsiden. Valgfri kampanje/årsak lagres sammen med rabatten. Fast vedlikehold og andre abonnementer rabatteres ikke. Førpris, spart beløp, ny nettsidepris og alle betalingsvalg vises før lagring. Eksempel: 30 000 kr med 10 % rabatt gir 27 000 kr, eller 2 250 kr i 12 avdrag pluss 499 kr vedlikehold = 2 749 kr/mnd.

API-et godtar bare prosent og årsak fra klienten, og beregner prisene fra katalogen. Rabatten rundes én gang til nærmeste øre, med halve øre oppover. Ordrelinjens eksisterende JSON-felt lagrer `original_unit_price_ore`, `discount_percent`, `discount_ore` og `discount_reason`; ingen databasemigrasjon kreves. Lagrede ordre bevarer prisgrunnlaget. Endres et utkast, brukes dagens katalogpris og valgt rabatt, og eksisterende lederkontroll nullstilles. Eldre ordre og idempotensnøkler uten rabatt er fortsatt gyldige. Publiser backend før frontend.

Migrasjon **0020** lagrer `orders.payment_months`; tidligere ordre får verdien 1. Betalingsperioden fryses ved opprettelse. API og database avviser delbetaling uten et positivt engangsbeløp som gir minst ett øre per avdrag. Prislinjene beholder katalogprisen fra opprettelsen. Endres linjene i et redigerbart utkast, beregnes avdragene fra den nye summen og eksisterende lederkontroll nullstilles som før.

`frontend/src/lib/installments.ts` beregner i hele øre: de første avdragene rundes ned, og restbeløpet legges til siste avdrag. Dermed summerer avdragene alltid til nøyaktig totalpris. Valget og betalingsoversikten vises igjen ved åpning av utkastet. Dette oppretter ikke fakturaer, betalingskrav eller en bekreftet kundeavtale. Publiser migrasjon og backend før frontend.

- Backendtester dekker registrering uten produkter, prisgrunnlag, gjentatt innsending, dokumentasjon, tilgang og prisbeskyttelse.
- Nettlesertestene registrerer produktfrie utkast, godkjenner internt og kontrollerer at kundesignering fortsatt gjenstår på PC og mobil. Historiske ordre har egne regresjonstester.
- Testene bruker testdatabase og demonstrasjon; ingen kundeavtaler opprettes i produksjon.
