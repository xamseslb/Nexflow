# Kundetest: telefonstatus, ringelister og lesbarhet

Denne gjennomgangen dekker kundereiser i nettleser på PC og mobilstørrelse. Den erstatter ikke testing på fysiske iOS-/Android-enheter eller hos en telefonileverandør.

## Endringer

- Grønn hake og «Telefon funnet», eller rødt kryss og «Mangler telefon», i leadliste, tavle, kunderegister og kontaktkort. Nummerforslag merkes «må godkjennes»; funnet nummer betyr ikke at oppringing er tillatt.
- Telefonfilter kan kombineres med søk og eksisterende statusfiltre. Sperring, prioritet og gjennomgangsstatus beholdes.
- Ringelisteadministrasjonen har «Alle», «I denne listen» og «Utenfor listen». Leder/admin kan flytte inn kontakter og ta dem ut igjen. Fjerning gjelder medlemskap, ikke kundedata, salgsstatus eller historikk.
- Listefiltrering skjer på serveren før grensen på 500 søkeresultater. Avgrens søket når grensen nås.
- «Forrige»/«Neste» blar gjennom listekontakter uten å opprette samtaler. En eksisterende reservasjon frigjøres ved bytte. Oppringing kontrolleres fortsatt av serveren. Under en aktiv samtale må utfallet lagres før man blar videre.
- Kundesiden arvet faste lyse tekstfarger. Den bruker nå den felles paletten for navn, salgsprosess, samtaler, avtaler og kvalitetskontroll i begge temaer.
- Felles hjelpetekst og dialogstiler følger også temaet, i stedet for å bygge inn faste farger fra lyst tema.

## Testdekning

| Område | Kontroll |
| --- | --- |
| Innlogging og omvisning | Validering, vis/skjul passord, utlogging, utløpte lenker, hopp over og gjenåpning; brukerpreferanser på en ny enhet med simulert API |
| Navigasjon og tema | PC, mobil og nettbrettbredder, tastatur, meny, mørkt/lyst tema, lagring og feil ved lagring |
| Leads og telefon | Søk, status, tavle/liste, med/uten telefon, nummerforslag, sperrede leads og kort sammendrag |
| Ringekøer | Opprettelse, tildeling, inn/ut av liste, forrige/neste, tilbakekalling, samtaleutfall, notater og overgang til møte/salg |
| Kunderegister | Søk, profil, salgsprosess, historikk, kvalitetskontroll, ordretilknytning og tekstkontrast på minst 4,5:1 for kontrollerte tekstelementer |
| Kalender og oppfølging | Opprettelse, dato- og visningsvalg, utført oppfølging, møtekvalifisering, utfall og kalenderfil |
| Produkter, ordre og innboks | Produktendringer, prislåsing, dokumentert bekreftelse, manuell journal, kolonnevalg og eksport |
| Rapporter og prosjekter | Periode-/teamfiltre, salgsfordeling, prosjektbytte, roller og tilbake til filtrerte rapporter |
| Bedriftssøk | Bransjevalg, lagring, pause, gjennomgang, feilhåndtering og kobling til ringekø |
| Backend | PostgreSQL med RLS, rolle- og prosjektgrenser, samtidige reservasjoner, atomiske endringer og bevart historikk ved fjerning fra liste |
| PWA | Produksjonsbygg, offline-skall og at API-data ikke hurtiglagres av service worker |

Automatiserte brukerflyter bruker fiktive demo-/API-data. Backendtester bruker en separat lokal PostgreSQL-database. Ingen virkelige kunder blir ringt, ingen tilbud sendes og ingen testordre opprettes i produksjon.

Telavox, SMS/e-post, automatisk mottak av kundesvar, Bahnhof-overføring og automatisk samtaleanalyse er fortsatt ikke integrert. De kan derfor ikke være en del av en bestått test av eksterne leverandører.

## Drift

Endringen trenger ingen databasemigrasjon. Publiser backend før frontend, fordi uttak fra liste og medlemskapsfiltrering bruker nye API-funksjoner. Ved frontendbygg må `VITE_API_URL` settes til produksjons-API-et; utviklingsverdien `/api/v1` skal ikke brukes på Netlify.

Publiserings- og valideringsresultatet føres i `full-crm-release.md`.
