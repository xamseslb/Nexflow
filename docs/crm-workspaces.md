# CRM-arbeidsområder og referanser

## Grunnlag

Utvidelsen bygger på kundens 18 fotografier av Centi CRM og eksisterende Nexflow-funksjoner. Bildene viser skjerminnhold og enkelte kontroller, men ikke hele systemets atferd. Kunden har bedt oss tolke de manglende arbeidsflytene, bruke mørkt tema som standard med lyst alternativ, og utsette Telavox, utsending og Bahnhof-integrasjon.

REA undersøkte den offentlige inngangen til `https://www.centicrm.no`. Den videresendte til `/logg-inn?next=%2F`. Ingen innloggede sider eller skjult kildekode ble undersøkt. REA-evidens: `ev_cd090a69b78ec7dd3547d4e813a32b930e14aba7dbf57d926b09e7dce46c7620`. Implementasjonen er Nexflows egen; fotografienes navn, telefonnumre og kundedata inngår ikke i demodataene.

## Funksjonskart

| Synlig i referansene | Løsning i Nexflow | Tolkning eller gjenstående tilkobling |
| --- | --- | --- |
| Oversikt med neste oppfølging, hendelser og periodevalg | Neste tilbakekalling, forfalte ordre, personlig aktivitet og eksisterende prosjektoversikt | Varsler bygger på lagrede oppfølginger, ikke leverandørspesifikke krav til fødselsdato |
| Min statistikk og ledertavle | Personlige måltall, dag/uke/måned, aktivitetsgraf, tabell og lederens teamoversikt | Telefoni og arbeidstid krever datakilder; ingen konstruerte målinger |
| Ukentlig analyse av samtaler | Veiledning basert på registrerte aktiviteter | Analyse av lydopptak og transkripsjoner er utsatt |
| Ordre med status, søk, filtre, kolonner og detaljvisning | Lagrede ordre, prislinjer, sortering, valgte kolonner, flervalg og CSV-eksport, dokumenterte statusoverganger | Generisk produkt- og ordremodell; ingen skjult ordreoverføring |
| Innboks med tilbud og kundesvar | Manuell journal med inn-/utgående notater og referanse til kundens svar | Automatisk sending, leveringsstatus og innhenting av svar krever leverandør |
| Produktkatalog med kategorier og priser | Søk, kategorier, varenummer, engangs-/måneds-/årspris, mva-grunnlag og arkivering | Kunden legger inn sin egen katalog |
| Kalender i måned/uke/dag/liste | Kalender for møter og oppfølging, filtrering og åpning av kundekort | Ingen ekstern kalendersynkronisering |
| Kart i sidemenyen | Kunderegister gruppert på sted, frivillig OpenStreetMap-områdekart | Ingen dokumentert Centi-kartflyt i bildene; ikke adressegeokoding eller dekningssøk |
| Innstillinger i sidemenyen | Lagret temavalg, hjelp/omvisning og tydelig integrasjonsstatus | Tema følger innlogget bruker via Supabase-metadata |

Ringekøer, samtaleutfall, kundehistorikk, bedriftssøk, prosjektstyring, møtebooking, salgsregistrering, dokumenter, oppgaver og rapporter er beholdt.

## Design og kode

### Rask leadvisning

Leadkort, ringekø og kundeprofil deler `LeadBrief`: telefon først, kontaktbeskrivelse rett under, og deretter «Kort fortalt». Sammendraget er et utdrag på høyst to setninger og 200 tegn. Originaltekst og lange samtalenotater beholdes bak utvidbare felt; bedriftsdetaljer er lukket ved åpning. Avtalt tilbakekalling vises separat, slik at tidspunktet ikke forsvinner i et forkortet sammendrag.

Telefonforslag kan ha `contact_name` og `contact_role` i eksisterende `enrichment.website_phones`. Arbeideren leser disse fra en nettsides eksplisitte `Person`/`ContactPoint`-data med samme telefonnummer, eller fra en tydelig avdelingsetikett på telefonlenken. Uenige navn/roller gir ingen persontilknytning. En daglig leder i registeret blir ikke koblet til et telefonnummer uten kildebelegg. Registrert kontakt vises som nettopp registrert kontakt. Når bare ett nummer er kjent og ingen kontaktinformasjon finnes, vises «Eneste nummer som ble funnet»; ved flere nummer brukes «Kontaktperson ikke oppgitt».

Endringen trenger ingen ny databasemigrasjon. Eksisterende oppføringer fungerer uten de valgfrie feltene. Nye kildeopplysninger kommer ved neste vellykkede oppslag etter utrulling av arbeideren og API-et; frontend alene oppdaterer ikke lagrede treff.

Kontroll av leadvisningen: 36 nettlesertester bestått på PC og mobil, 11 relevante backendtester bestått og ett PostgreSQL-tilfelle utelatt fra denne målrettede kjøringen. Produksjonsbygg og Ruff bestått. Skjermbilder kontrollert i begge skjermstørrelser.

### Felles utforming og moduler

Den mørke arbeidsflaten bruker dempede flater, tynne skillelinjer, blå handlinger og Nexflows grønne merke. Tabeller og kalendere prioriterer informasjonstetthet. Lysmodus bruker samme semantiske fargetokens, oppsett og kontroller. `frontend/src/theme.css` er fargekilden; komponentstilark skal bruke tokens i stedet for egne faste paletter.

Nye arbeidsområder lastes ved behov med React lazy/Suspense. `components/commerce` inneholder katalog, ordre og journal; `components/activity` inneholder kalender og statistikk. `lib/commerce.ts` samler API-typer og en separat demotjeneste. Datoverktøyene håndterer norsk lokal dato uten å anta at alle døgn har 24 timer. Backend er autoritet for pris, tilgang og statusoverganger.

Kommentarer forklarer særlig hvorfor pristall fryses, hvorfor journalen ikke sender meldinger, og hvordan datoperioder og RLS avgrenser data. Legg nye domeneendringer i disse modulene fremfor flere grener i hovedkomponenten.

## Undersøkte designkilder

- [Carbon: Data table](https://www.carbondesignsystem.com/building-blocks/core/components/data-table/guidelines): tabellverktøylinje, sortering, filtrering og handlinger for valgte rader.
- [Kokonut UI](https://kokonutui.com/): React-komponentreferanser og visuell organisering; ingen ny avhengighet lagt til.
- [Motion: Accessibility](https://motion.dev/docs/react-accessibility): hensyn til redusert bevegelse. Nexflow bruker hovedsakelig CSS og SVG.
- [OpenStreetMap: Export](https://wiki.openstreetmap.org/wiki/Export): områdekart som innbygging med synlig kildehenvisning.

## Kontroll før videre utvikling

Kjør TypeScript/produksjonsbygg, formattering, backendtester med isolert PostgreSQL, Playwright på PC og mobil og PWA-testene som beskrevet i README. Ordretestene kontrollerer RLS, serverberegnede prislinjer, låsing, samtidighet og statusregler. Kalender-/statistikktestene kontrollerer norsk tid og tilgang. Nettlesertestene prøver nye arbeidsflyter, temavalg og omvisning sammen med de eksisterende funksjonene.

Før en ekstern leverandør kobles til, må adapteren ha egne idempotente jobber og faktisk leverings-/feilstatus. Den manuelle journalens hendelser skal ikke automatisk behandles som tidligere utsendelser.

## Verifisert 1. desember 2026

- Produksjonsbygg og TypeScript: bestått. Nye arbeidsområder bygges som egne moduler.
- Backend: 155 tester bestått med isolert PostgreSQL, inkludert migrasjon 0013. Én deprekasjonsadvarsel fra testklientens HTTP-avhengighet.
- Playwright: 109 scenarier bestått samlet over full kjøring og målrettet kontroll av rettelser. Ett desktop-spesifikt tilfelle hoppes over på mobil.
- PWA: frakoblet oppstart og første åpning av ordre/kalender uten nett bestått. API-svar blir ikke lagt i statisk cache.
- Prettier, Ruff og diff-kontroll: bestått. Mørke og lyse skjermbilder kontrollert på PC og mobil.

Hele CRM-utvidelsen er senere samme dag publisert med migrasjon 0013, ny API-versjon og komplett frontend. Se [publiseringsnotatet for hele CRM](full-crm-release.md) for versjoner, produksjonskontroll og tilbakeføring. Nettlesertestene bruker demo eller isolerte API-/Supabase-svar; publiseringsnotatet skiller disse fra kontrollen med kundens faktiske tilgang.
