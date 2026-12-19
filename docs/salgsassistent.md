# Før du ringer

Åpne Kunder, gå til ringemodus og velg **Før du ringer** på en bedrift.
I demonstrasjonen viser Fjord & Form forskjellen mellom mobil og PC.
Velg et tema, les forslaget høyt og velg **Bruk åpningen**. **Bruk standard**
gjenoppretter det vanlige manuset. Bytte av kunde nullstiller valgene.

## Lokal drift

Ingen API-nøkkel eller migrasjon er nødvendig. Nettleseren bruker den lagrede
nettsidesjekken fra CRM, inntil fem lokale og fem øvrige treff fra de innlastede
prosjektdataene og den aktive tjenestekatalogen. Den separate knappen
**Konkurrenter** kan i tillegg hente nye offentlige treff. «Før du ringer»
gjør ingen nye nettsideoppslag. Layoutfunn gjelder målte elementer, ikke
en helhetsvurdering av design. Bare sjekker fra de siste sju dagene brukes.
Fiktive demomålinger er merket. Bekreftede behov veier tyngre enn forslag.
Selgeren må selv velge en pakke. Forslag endrer ingen eksisterende priser.

## Valgfri prioritering med AI senere

Dette er av som standard. For å aktivere må driftsansvarlig publisere den
nye API-versjonen på Render og konfigurere ett prosjekt. Sett forbruksgrenser
hos leverandøren. Avklar databehandling og kostnader før aktivering.

| Variabel på Render | Verdi |
| --- | --- |
| BRIEF_PROVIDER | local (standard), openai eller claude |
| BRIEF_PROJECT | UUID for prosjektet som har tilgang |
| BRIEF_MODEL | Modell-ID med støtte for valgt grensesnitt |
| BRIEF_HOURLY_LIMIT | Maksimalt antall forsøk per time per serverprosess. 0 slår av. |
| OPENAI_API_KEY | Kun som serverhemmelighet ved bruk av OpenAI |
| ANTHROPIC_API_KEY | Kun som serverhemmelighet ved bruk av Claude |

Bygg frontend på Cloudflare med VITE_ENABLE_BRIEF_AI=true for å vise knappen
**La AI velge tema**. Legg aldri leverandørnøkler i frontend. For å bytte
leverandør oppdaterer du modell, nøkkel og BRIEF_PROVIDER på serveren.
Sett BRIEF_PROVIDER=local for å stoppe kall. Fjern frontendflagget ved neste bygg.
Prosessgrensen nullstilles ved omstart og utgjør ingen månedlig budsjettgaranti.

Kun eksplisitt klikk utenfor demoen kan starte prioritering. API-et kontrollerer
prosjekt, rolle og lead. Leverandøren mottar faste kategorier for bransje,
nettsted, mobil, kontaktskjema, bestilling og eventuell sammenligningsforskjell.
Navn, identifikatorer, fritekst, notater, adresser og priser forblir utenfor
leverandørkallet. API-et godtar ett av fire temaer. Ved feil, tidsavbrudd eller
oppbrukt kvote fortsetter den lokale løsningen. Selve manuset fylles ut lokalt.

Adapterne bruker [OpenAI Responses](https://developers.openai.com/api/reference/resources/responses/methods/create)
og [Claude Messages](https://platform.claude.com/docs/en/api/messages/create).
Kontrakttestene i backend/tests/test_brief_angle.py simulerer begge tjenester.
Test først med et dedikert testprosjekt når dere velger å aktivere en betalt modell.
