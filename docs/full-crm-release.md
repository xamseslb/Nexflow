# Komplett CRM publisert – 1. desember 2026

Kundeversjonen er publisert på https://gorgeous-concha-82f7a1.netlify.app/.
Dette erstatter den isolerte leadpubliseringen tidligere samme dag.

## Versjoner i drift

- GitHub: [PR 1](https://github.com/xamseslb/Nexflow/pull/1), slått sammen som `41a3e14f74999f8a5d9bf97a40e645a2afb21362` etter vellykkede kontroller.
- Frontend: `c0cabd84ca725147b87b5d253533b159db9a4b7b`, Netlify-deploy `6b0f2abe53cac6b74ac81649`, publisert kl. 21:14 norsk tid.
- Hovedmodul: `assets/index-DLrwFrEl.js`. Statisk PWA-cache: `hub-static-497c22532d88d64a`.
- API: `e4e291fab40c90dee724f6dc961808a651674361`, Render-deploy `dep-dc7ii1hksfps73f4gaqg`. Den etterfølgende committen endret bare frontend og nettlesertester; backendkoden er identisk med den sammenslåtte versjonen.
- Supabase `udkigapetwzmyaqztkzj`: migrasjon `0013`, kjørt i én transaksjon med kontroll av utgangsversjon `0012` og kort låsetidsgrense.
- Den timebaserte arbeideren bruker nå den oppdaterte `main`-grenen. Tidsplan, kvoter, hemmeligheter og gratis runneroppsett ble ikke endret under publiseringen. En ny produksjonskjøring ble ikke manuelt utløst som del av kontrollen.

## Data og tilgang

Før migrasjonen var produkttabellen tom, databasen hadde 401 leads og ingen salg. En kopi av den berørte produkttabellen ble tatt i `hub_private.products_before_0013_20261201`, med RLS aktivert og klient-/runtime-tilgang fjernet. Dette er en kopi av den berørte tabellen, ikke en full databasebackup.

Etter migrasjonen var alle 401 leads bevart. `orders` og `order_messages` var tomme og hadde RLS aktivert. Kundeinnloggingen lastet de samme 223 tilgjengelige leads i «Pilot – bedrifter». Ingen kunder, salg, ordre eller samtaler ble opprettet under produksjonskontrollen.

## Verifikasjon

- 159 backendtester bestått med PostgreSQL, inkludert migrasjon og prosjektavgrenset tilgang.
- [GitHub-kontroll på publisert kildekode](https://github.com/xamseslb/Nexflow/actions/runs/46734792373): backend, frontend, formattering, bygg, nettlesertester og PWA bestått.
- Første CI-kjøring avdekket at registrert kontakt ble skjult uten telefon, samt to mobiltester som sjekket menyen før innloggingen var ferdig. Kontaktvisningen og testenes venting ble rettet; de fire berørte PC-/mobiltilfellene bestod lokalt før ny full CI-kjøring.
- Produksjonsbygget brukte eksplisitt `VITE_API_URL=https://nexflow-api-cms0.onrender.com/api/v1` og `VITE_DEMO_MODE=false`. API- og Supabase-vertsnavn ble kontrollert i ferdig JavaScript.
- Den faktiske produksjonspakken bestod PWA-testen lokalt.
- Render rapporterte «Deploy succeeded | Live» og helseendepunktet svarte HTTP 200.
- Innlogget kontroll på kundelenken: mørkt tema, meny, oversikt, produktkatalog, ordre, dialogjournal, kalender, personlig statistikk, innstillinger og kort leadvisning. Lysmodus ble lagret og beholdt ved oppdatering; mørk modus ble deretter gjenopprettet. Ingen konsollfeil ble registrert under kontrollen.
- Produksjonskontrollen brukte kundens eksisterende selgertilgang og tom katalog/ordreliste. Oppretting og pris-/statusregler ble kontrollert i de automatiserte testene; ingen fiktive ordre ble lagt inn i produksjon.

## Fortsatt avgrenset

Telefoni, samtaleopptak, automatisk SMS/e-post og overføring til leverandør er ikke koblet til. Innboksen er en manuell journal og merkes slik i grensesnittet. Produktkatalogen må fylles av en prosjektadministrator før reelle ordre kan opprettes. Det ble ikke bestilt betalte tjenester eller endret abonnement.

## Tilbakeføring og videre publisering

Forrige Netlify-deploy er `6b0ec05cb9c5fa09d3be4882`. Den kan publiseres igjen fra Netlify ved behov. Render brukte tidligere commit `54971c0df69827e6bfb177726d62d22ae3af25c3`. Migrasjonen er additiv og beholdes ved en vanlig kode-tilbakeføring; ikke kjør en destruktiv nedgradering etter at ordre er opprettet.

Render er fortsatt satt til manuell publisering fra den historiske grenen `codex/render-pilot`; denne utgaven ble publisert med «Deploy a specific commit». Bruk kontrollert commit fra `main` ved neste publisering, ikke «Deploy latest commit» fra den gamle grenen. Netlify bruker manuell opplasting av produksjonsbygget. `.env.local` har lokal API-proxy og må fortsatt overstyres ved produksjonsbygg.
