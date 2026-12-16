# Kundens arbeidsflyt – desember 2026

## Arbeidsområder og ansvar

- **Oppfølging** samler kalender, oppgavekø og spesialistfordeling for telefonsalg.
  Kalenderens dato åpner en dagsliste. En åpen oppgave kan flyttes av sin ansvarlige
  eller av leder/admin. Fullførte og avbrutte oppgaver kan ikke flyttes.
- **Teammøter** er egne interne møter uten kundetilknytning. Leder/admin oppretter,
  redigerer og avlyser; prosjektets operative medarbeidere kan lese. Ingen e-post
  eller ekstern kalenderinvitasjon sendes. Nye kundemøter tilbys ikke i menyen, kundekortet eller samtaleutfallene.
  Historiske kundemøter beholdes som lesbar historikk på kunden. Kalenderikonet
  varsler om interne teammøter og viser kundeoppfølginger.
- **Avtaler** har faner for bestillinger/avtaler og historisk salgsarkiv/opptjening.
  Dette er en felles inngang; datamodellene, lederkontrollen og beregningene er
  beholdt. Partnerrollen beholder sin eksisterende lesetilgang til salgsarkivet.
- **Kunder → Ringemodus** viser én kontakt på selve siden. Neste/forrige logger
  ingen samtale. En påbegynt samtale må få et utfall eller forkastes før økten lukkes.
- **Min statistikk** har separate perioder for nøkkeltall og grafer. Grafen starter
  på inneværende uke fordelt på klokkeslett og kan vise dager i stedet.

## Samtaletid og datagrunnlag

Selgeren starter og stopper en manuell timer i ringemodus. Ingen måling lagres før
utfallet lagres. `talk_seconds = null` betyr ikke målt; null skal ikke gjøres om
til null sekunder. Statistikken viser målt andel og fordeler tiden etter tidspunktet
utfallet ble lagret. Automatisk telefoni, opptak og arbeidstidsmåling er ikke tilkoblet.
Maksimalt åtte timer per samtale; «Ikke svar» kan ikke ha positiv samtaletid.

## Nettsider og behovsanalyse

Kundelisten filtrerer før paginering: nettside funnet, ingen nettside registrert i
kilden, eller uavklart. En mislykket henting betyr ikke at nettsiden mangler.
Valgfri foreløpig prioritering setter manglende registrering først, uavklart etterpå
og funnet nettside sist. Dette er ikke en beregnet salgssannsynlighet eller en
kvalitetsvurdering av nettsiden. Konkrete kriterier for salgsvanskelighet avventer kunden.

Bestillingsutkastet har en valgfri behovsanalyse med fire steg: mål, omfang,
viktigste funksjon og innhold. Svarene lagres i ordrenotatet sammen med fritekst.
Kundebytte nullstiller svarene. Analysen endrer ikke katalogpriser, rabatt eller
betalingsplan og lover ikke at ønskede funksjoner inngår i valgt pakke.
Endelige priser, kundens kalkulatoreksempel og eventuell AI-integrasjon avventer avklaring.

## Manuell gjennomgang

Bruk demo eller et eget testprosjekt:

1. Opprett et teammøte som leder, naviger bort og tilbake, flytt tidspunktet og avlys.
   Kontroller at det finnes i historikken og ikke oppretter et kundemøte.
2. Opprett en oppfølging, klikk på datoen i kalenderen, åpne oppgaven og flytt den.
   Kontroller nytt tidspunkt og at status fortsatt er åpen. Åpne kundekortet derfra.
3. Kontroller at kundekort og samtaleutfall ikke tilbyr kundemøte. Gamle møter
   skal fortsatt være lesbare i kundens historikk. Kalenderikonet viser teammøter.
4. Velg Kunder → Ringemodus, start en simulert samtale, start/stopp timeren og lagre
   et besvart utfall. Kontroller samtaletid i statistikken og at neste kunde vises.
5. Vis dagens nøkkeltall og ukens graf samtidig. Bytt mellom klokkeslett og dager.
6. Åpne Full liste og prøv alle nettsidefiltrene og foreløpig prioritering.
7. Legg inn bestilling, svar på behovsanalysen, velg pakke, rabatt og delbetaling.
   Lagre utkastet og kontroller notat og pris. Ingen reell bestilling bekreftes av dette.
8. Åpne Salgsarkiv og opptjening under Avtaler og kontroller gamle salg og eksport.

## Publiseringsrekkefølge

Migrasjon **0022** må kjøres før den nye backendversjonen. Den legger til internmøter,
et valgfritt felt for målt samtaletid og oppdateringstillatelse for oppgavefrister.
Eksisterende samtaler forblir uten målt tid. Kjør backend og kontroller API-et før
frontend publiseres; eldre backend har ikke teammøte-endepunktet eller tidsfeltet.

Regresjonstester finnes i `test_team_meetings.py`, `test_talk_time.py`,
`test_follow_ups.py`, `test_customer_websites.py` og tilhørende Playwright-tester.
Se [testing.md](testing.md) for disponibel database og testkommandoer.
