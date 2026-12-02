# Kundearbeidsflate og intern kalkulator

## Selgerens arbeidsflyt

**Kunder** åpner fanen **Neste kunde**. Den bruker eksisterende ringelister,
reservasjoner og ringetillatelser. Første tilgjengelige liste åpnes automatisk;
«Tilbake til listene» lar selgeren velge en annen tilgjengelig liste. Lederens
tildeling og eksisterende prioritering innenfor listen gjelder fortsatt.
**Full liste** gir tilgang til kunderegisteret, søk og historikk.

Et avslag registreres med «Nei / avslag», en årsak og et valgfritt samtalenotat.
Kodene er `no_need`, `price`, `existing_supplier`, `timing` og `other`.
«Annet» kan utdypes i notatet. Årsakene vises i samtalehistorikken og
aktivitetsstatistikken innenfor valgt prosjekt, periode og brukertilgang.
Eldre avslag uten årsak beholdes som «Ikke oppgitt» i statistikken.

**Oppfølging** åpner skjemaet på kundekortet. Selgerens egen oppgave opprettes
med innlogget bruker som ansvarlig, mens lederens eksisterende tildelingsflyt
beholdes. Åpne oppgaver og registrerte oppringinger gir gul toppmarkering og
en påminnelse om å lese tidligere samtaler og kundenotater.

## Kalenderikonet

Ikonet øverst bruker samme kalender-API som kalenderen, med `scope=mine`.
Det viser neste møte og gjenværende minutter fra 60 minutter før møtestart,
dagens åpne oppfølginger og neste planlagte oppringing. Åpne oppfølginger fra
ikonet tar brukeren til riktig kunde. Fullførte og avbrutte oppgaver telles ikke.
Klokken oppdateres hvert 15. sekund og serverdata hentes minst hvert minutt.
Tidspunkter vises i norsk tid. Det opprettes ingen nye eksterne varsler.

## Tjenester, priser og bestillinger

Leder/admin administrerer **Tjenester og priser**. Eksisterende katalog-API
brukes for navn, forklaring, pris i øre, avgiftsgrunnlag og betalingsintervall.
Selgere har lesetilgang til aktive tjenester gjennom kalkulatoren.

**Legg inn bestilling** på kundekortet åpner **Intern priskalkulator** med
riktig kunde valgt. Valg og antall beregner separate engangs-, måneds- og
årssummer. Informasjonsknappen viser lederens tjenestebeskrivelse.
Tjenester med ulike avgiftsgrunnlag kan ikke blandes i samme utkast.

Bare «Lagre bestillingsutkast» oppretter en ordre. API-et fastsetter prisene fra
katalogen og lagrer et prissnapshot. Gjentatt innsending med samme nøkkel
oppretter ikke flere ordre. Beregningen sender ikke tilbud, bekrefter ikke
avtalen og endrer ikke kunden til solgt. Eksisterende dokumenterte
statusoverganger og direkte registrering av allerede inngåtte avtaler beholdes.

## Kode og publisering

- `frontend/src/components/CallQueues.tsx`: samme ringekølogikk som før, også inne i Kunder.
- `frontend/src/components/WorkdayAgenda.tsx`: kalenderikon og nedtelling.
- `frontend/src/components/FollowUpBanner.tsx`: gul oppfølgingsmarkering.
- `frontend/src/components/commerce/ServiceCalculator.tsx`: intern beregning og utkast.
- `backend/app/calls.py`: lagring og idempotens for samtaleutfall.
- `backend/app/activity_insights.py`: summering av avslagsårsaker med prosjekt-/brukerfilter.

Publiser migrasjon **0016** før ny backend og deretter frontend. Den legger
til en valgfri `hub.calls.decline_reason` med databasebegrensning til kjente
årsaker og utfallet `declined`. Gamle klienter og historiske samtaler kan
fortsatt mangle årsak. Nye frontendskjemaer krever et valg ved avslag.

Testene i `backend/tests/test_decline_reason.py` dekker validering, gjentatt
innsending, historikk og brukeravgrenset statistikk. Nettlesertestene i
`frontend/tests/sales-workspace.spec.ts` dekker kundekø, full liste, avslag,
oppfølging, kalender og kalkulator på PC og mobil. Testene bruker fiktive data.

## Videre avklaringer og implementasjon

Kundens svar om Telavox, spesialistoppfølging, avslagsfordeling, lederstyrte
besøksruter og BankID er samlet i [kundens avklaringer](customer-decisions.md).
Dette dokumentet beskriver første del i migrasjon 0016; 0017–0018 legger til
besøksplaner og endrer nye avtaler til lederkontroll med separat kundesignering.

Faktisk samtaletid krever telefonikilde eller eksplisitt avtale om manuell
timer. Ingen ringetid eller samtalevarighet antas ut fra en reservasjon.
Endelig prioritering mellom ringelister, permanente kontaktreservasjoner,
AI-anbefalinger og detaljene i kartets navigasjonsmoduser
avklares før de bygges videre. Ingen priser eller tjenesteløfter fylles inn
på kundens vegne.
