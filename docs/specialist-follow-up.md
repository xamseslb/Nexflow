# Spesialistfordeling og utsatt oppringing

## Selgerens flyt

På kundekortet ligger **Spesialistoppfølging → Be om spesialist**. Velg en aktiv
tjeneste, beskriv ønsket resultat og hva fagpersonen må avklare. Registrer eventuelt
ønsket tidspunkt og alternative tider. Hver tjeneste kan ha sin egen forespørsel,
samtidig som selgerens vanlige oppfølginger fortsetter.

Under **Oppfølging → Spesialistfordeling** ser leder/admin prosjektets forespørsler
og tildeler en aktiv medarbeider. Selgere ser bare forespørsler de har opprettet
eller fått tildelt. Mottakeren kan avslutte med et resultatnotat som også vises hos
avsenderen. Ønsket tid er ikke et booket eller bekreftet møte. Bruk den eksisterende
møteflyten når tidspunkt faktisk er avtalt; ingen e-post eller SMS sendes her.

Forespørselen inneholder et avgrenset sammendrag (bedrift, bransje, sted og behov).
Den gir ikke tilgang til avsenderens øvrige ringeliste eller private kundehistorikk.
Lederen må fortsatt tildele nødvendig kundetilgang før spesialisten skal ringe
gjennom CRM-et. Flere oppdrag flytter derfor ikke kundens eierskap frem og tilbake.

## Avslag og gjenoppringing

- **Feil tidspunkt med dato:** Kunden får status oppringing og holdes ute av både
  ringekøen og manuell ringetillatelse frem til tidspunktet. Køen finner kunden
  automatisk når datoen er nådd, uten en ny bakgrunnsjobb. Eksisterende
  kontakt-/reservasjonskontroller gjelder fortsatt.
- **Feil tidspunkt uten dato:** Kunden går bak ferske kontakter i samme kø.
  Registrerte, forfalte oppringinger beholder sin prioritet.
- **For dyrt:** Avslag, ute av aktiv kø. Finnes under **Kunder → Full liste →
  Avslagskategori → For dyrt · kampanjer**. Leder kan senere flytte aktuelle kunder
  til en winback-liste gjennom eksisterende listeadministrasjon.
- **Ikke behov / har leverandør / annet:** Beholdes som avslag med egen kategori.
- **Kunden ber om ikke å bli kontaktet:** Begrunnelse kreves, ringing sperres straks,
  og en sak opprettes i lederens kvalitetskontroll. Gjennomgang opphever ikke sperren.

Samtalen beholder utfallet `declined` for statistikk også når kunden skal kontaktes
senere. `last_decline_reason` gjør den siste avslagsgrunnen søkbar uten å omskrive
samtalehistorikk. Gamle avslag får kategori ved migrering, men blir aldri automatisk
gjenåpnet. Tidspunkt tolkes eksplisitt i Europe/Oslo, også på maskiner i andre tidssoner.

## Tjenesteforslag

Kundekortet viser opptil tre forslag fra prosjektets aktive tjenestekatalog.
Regler for registrert bransje gir en kort mulig nytte og et spørsmål som selgeren
kan avklare. Ukjent bransje eller manglende katalog gir en ærlig tomtilstand.
Forslagene er **lokale, regelbaserte bransjeforslag**, ikke en ekstern AI-analyse
eller bekreftede behov. Det finnes ingen språkmodellintegrasjon i denne leveransen.
Navn og priser diktes ikke opp, og ingen bestilling opprettes fra et forslag.

## Kode og verifikasjon

- `backend/app/specialists.py`, `specialist_models.py`: forespørsler, tildeling,
  idempotens, versjonskonflikter og audit. RLS og en databasetrigger beskytter tildeling.
- `backend/app/calls.py`, `call_lists.py`: atomisk avslag, sperring og køprioritet.
- `frontend/src/components/SpecialistWork.tsx`: selgerens og lederens arbeidsflate.
- `frontend/src/lib/serviceSuggestions.ts`: forklarbare regler uten nettverkskall.
- `frontend/src/components/DeclineReason.tsx`: felles årsaks-/datofelt i begge ringeflyter.
- Migrasjon **0019** må kjøres før backend og frontend publiseres.
- `backend/tests/test_specialist_recycling.py` tester ekte PostgreSQL/RLS,
  gjentatt innsending, datostyring, isolasjon og køsortering.
- `frontend/tests/specialist-recycling.spec.ts` tester flytene på PC og emulert mobil.

Telefoni, BankID, automatiske meldinger og AI-leverandør er fortsatt separate integrasjoner.
