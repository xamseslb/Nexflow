# Kundedialog på kundekortet

Kundenotater, neste oppfølging og avtalehistorikk er tilgjengelig direkte fra leadkortet. «Samtaler innboks» er fjernet fra menyen. Kunderegisteret viser de samme kundenotatene og oppgavene.

- Et kundenotat lagres på kunden og krever ingen avtale eller produkt. Historikken er uforanderlig, og gjentatt innsending med samme nøkkel lager ikke duplikater.
- Oppfølging kan opprettes og fullføres fra kortet. Tidspunkt tolkes som norsk tid. Oppgaver vises også i kalender og oppfølgingsliste. Inngåtte avtaler kan følges opp; avviste leads kan ikke få nye oppgaver.
- «Avtaler og kundedialog» åpner kundens avtale uten å forlate kortet. Under avtalen kan selgeren dokumentere notater og kundesvar. Dette sender ingen melding og bekrefter ikke avtalen automatisk.
- Samtalehistorikk og møter beholdes. I demonstrasjon lagres endringer bare i den aktive økten.

Migrasjon **0015** oppretter `hub.customer_notes`. Tilgangen følger synlige leads og samme prinsipp som samtalenotater: leder/admin, forfatter eller selger som har overtatt ringelisten. Andre selgere i felles kø ser ikke hverandres notater. API-et gir kun lesing og oppretting. Migrasjon og backend må publiseres før frontend.

Verifikasjon dekker lagring, gjentatt innsending, tilgang mellom brukere/prosjekter, overføring av ringeliste, sideinndeling, oppfølging etter inngått avtale, og bruk fra både kunderegister og leadkort på PC/mobil.
