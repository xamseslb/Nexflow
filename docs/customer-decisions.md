# Kundens avklaringer – desember 2026

Dette er krav fra kundens meldinger, med implementert status skilt fra kommende
integrasjoner. Bilder av meldinger er kravgrunnlag, ikke bevis på leverandørtilgang,
kundesignatur eller at en funksjon allerede er publisert.

## Besøksruter – implementert lokalt

Under **Kart → Besøksruter** kan leder/admin foreslå opptil ti stopp fra samme by
i det innlastede kundeutvalget. Lederen kan velge opptil 50 stopp, justere
rekkefølgen, velge til fots/bil, legge inn praktisk informasjon og tildele en selger.
En rute uten mottaker er bare synlig for ledere. Selgeren ser bare aktive ruter
som er tildelt vedkommende, og kan åpne kundekort, registrere besøk eller hoppe
over et stopp. Dette endrer ikke kundens salgsstatus.

Ruten er en besøksplan, ikke beregnet navigasjon. Forslaget grupperer på registrert
by og sorterer navn; det påstår ikke at rekkefølgen er den korteste. Ingen nye
eksterne kartkall eller betalte kartabonnement startes. Kundenes eksakte
adressekoordinater er ikke tilgjengelige i dagens kartgrunnlag. Travel-modus med
virksomheter langs en faktisk vei, reisetid og automatisk ruteoptimalisering
krever et eget adresse-/kartgrunnlag og er ikke implementert her.

Tildeling gir ikke tilgang til en annen selgers private ringeliste. Mottakeren
må allerede ha tilgang til alle stopp. Endret kundetilgang skjuler stopp umiddelbart;
pausing eller fjerning av rutetildeling fjerner ruten fra selgerens arbeidsområde.
Oppretting er idempotent, tildeling bruker versjonskontroll, og besøkshistorikken
bevares. Tilgangen håndheves både av API og PostgreSQL RLS.

- `backend/app/visit_routes.py`: oppretting, tilgang, tildeling og besøk.
- `backend/app/visit_models.py`: vedvarende ruter og stopp.
- `frontend/src/components/VisitRoutes.tsx`: planlegging og selgervisning.
- Migrasjon **0017** og tester `test_visit_routes.py` / `visit-routes.spec.ts`.

## Bestillinger og kundesignering – intern kontroll implementert lokalt

Kunden ønsker lederkontroll i oppstartsfasen og BankID-signering av hver avtale.
Nye bestillinger og produktfrie avtaleforslag blir derfor **utkast** med krav om
lederkontroll. Selgerens beskrivelse av kundesvaret lagres i journalen. Den gjør
ikke kunden til solgt og oppretter ingen signatur.

Leder/admin åpner utkastet i Avtaler og velger **Gjennomgå bestillingen**. Kontrollnotat,
bruker og tidspunkt lagres med journal og audit. Endrede tjenestelinjer eller priser
nullstiller kontrollen, slik at nytt grunnlag må gjennomgås. Etter intern godkjenning
kan tilbud dokumenteres. Nye ordre kan ikke manuelt endres til kundebekreftet eller
fullført før en verifisert signeringsintegrasjon er bygget. Dette er også sperret i
databasen, ikke bare skjult i skjermen.

Eksisterende ordre får `review_required=false` ved migrering og beholder sin
tidligere dokumenterte livssyklus. Nye rader får `true`; API-brukeren kan ikke slå
kravet av. Dette bevarer historiske avtaler uten å fremstille dem som BankID-signerte.

BankID-leverandør, avtaleinnhold, signatar, lydopptak og automatisert innsending er
ikke koblet til. Kontrollnotatet er intern dokumentasjon, ikke en automatisk juridisk
vurdering. En fremtidig signeringsintegrasjon må kontrollere leverandørens hendelser
og binde signaturen til riktig avtaleversjon før den åpner for kundebekreftelse.

- `backend/app/commerce.py`: `review_order`, ny registrering og overgangssperre.
- `frontend/src/components/commerce/OrderDetail.tsx`: intern kontroll og signeringsstatus.
- Migrasjon **0018**, `test_order_review.py`, og oppdaterte avtaletester.
- Regresjonstester bruker eksplisitte historiske ordre for å kontrollere gammel livssyklus.

## Avklart, men neste implementasjonsdel

- **Telefoni:** Telavox brukes nå. Kunden ønsker å undersøke alternativer med
  medlytt og lederveiledning. Ingen leverandør er valgt på nytt, og ingen API-tilgang
  er mottatt. Samtaletid skal ikke utledes fra tiden et kundekort står åpent.
- **Spesialistoppfølging:** Flere oppfølginger per kunde må kunne eksistere samtidig.
  Enkle demo-/nettsideoppfølginger beholdes hos selger. Mer krevende tjenester
  sendes til booking-/ledertriage med tjeneste, behov, kort Q&A og ønskede tidspunkt.
  Dagens oppgaver støtter flere oppgaver og ledertildeling, men strukturert
  spesialistforespørsel og tidsbekreftelse er ennå ikke implementert.
- **Informasjonsmateriell:** Separate tjenestebriefer og korte/lange videoer ønskes.
  Innhold og e-postutsending må settes opp separat. Å lagre notat sender ingen e-post.
- **Avslag:** Feil tidspunkt skal tilbake til bunnen, ikke behov til nei-kategorien,
  og for dyrt til senere kampanjer. Dagens årsakslagring/statistikk er implementert;
  automatisk køfordeling etter årsak er ikke implementert ennå.
- **Ikke kontakt igjen:** Selger skal dokumentere forespørselen og sende den til
  ledergjennomgang. Ringing bør være pauset under gjennomgangen. Endelig klassifisering,
  Q&A og eventuell kobling til opptak er neste del; ingen automatisk gjenoppringing
  skal innføres for en kunde som har bedt om å ikke bli kontaktet.

## Utrulling

Endringene er lokale. Kjør migrasjonene **0016 → 0017 → 0018** før backend, deretter
frontend. Dagens kundelenke blir ikke oppdatert av et lokalt bygg.
