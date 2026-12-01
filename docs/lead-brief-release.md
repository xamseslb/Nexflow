# Publisering av kort leadvisning – 1. desember 2026

Dette er et historisk notat. Den isolerte utgaven er erstattet av [publiseringen av hele CRM](full-crm-release.md) senere samme dag.

Leadvisningen er publisert på https://gorgeous-concha-82f7a1.netlify.app/.
Netlify-deploy: `6b0ec05cb9c5fa09d3be4882`.
Produksjonsfil: `assets/index-Br5oTzn7.js`.

## Avgrensning

En isolert kopi i `.tmp/lead-release` bygger på `98aee6d` og inneholder kun endringene for kort leadvisning, telefonens kontaktbeskrivelse og kortere samtalenotater. Lokal commit: `683330d`. Den større CRM-utvidelsen og migrasjon 0013 er ikke publisert. Arbeidsmappens eksisterende endringer er beholdt.

Frontend bruker eksisterende produksjons-API og Supabase. Kortene fungerer med eksisterende opplysninger; manglende navn/stilling gjettes ikke. Utvidet innhenting av navn/stilling i scraperen er **ikke utrullet**. Automatisk godkjenningskontroll avviste push til GitHubs `main` fordi det også kan påvirke planlagte scraperkjøringer. Ingen remote-gren ble endret av det avviste forsøket. Videre backend-/workerutrulling avventer uttrykkelig godkjenning.

## Kontroll

- Isolert kundeversjon: 36 Playwright-tester bestått på PC og mobil.
- Backend: 11 relevante tester bestått; ett PostgreSQL-tilfelle utelatt fra den målrettede kjøringen.
- TypeScript og produksjonsbygg bestått. API- og Supabase-vertsnavn kontrollert i ferdig JavaScript.
- Innlogget kontroll på kundelenken: prosjektet lastet 223 leads; kort samtalegrunnlag og lukkede bedriftsdetaljer ble kontrollert på to eksisterende leadkort. Ingen samtaler, salg eller kundedata ble opprettet eller endret.

Første opplasting brukte feilaktig lokal API-adresse fra `.env.local`. Den ble tilbakeført til deploy `6af8ba94544f7a49b35a137f`, deretter erstattet av den verifiserte produksjonsversjonen ovenfor. Bruk alltid eksplisitt `VITE_API_URL=https://nexflow-api-cms0.onrender.com/api/v1` og `VITE_DEMO_MODE=false` ved manuelt produksjonsbygg; `.env.local` er utviklingskonfigurasjon med lokal proxy.

Godkjent frontendpakke: `.tmp/nexflow-lead-brief-production.zip`. Ikke publiser `.tmp/nexflow-lead-brief-release.zip`, som inneholder den tidligere lokale API-adressen.
