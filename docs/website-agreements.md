# Nettsideavtaler

Selgeren registrerer et vunnet nettsideoppdrag under **Avtaler → Registrer avtale**, eller direkte fra kundekortet. Velg kunden, beskriv leveransen, oppgi avtalt pris og prisgrunnlag, og noter hvordan kunden bekreftet. Månedlig drift, neste oppfølging og internt notat er valgfrie.

Avtalen lagres som bekreftet og vises på kundekortet og i antall inngåtte avtaler. Produktkatalogen trenger ikke inneholde produkter. **Tilbud fra katalog** beholder den eksisterende tilbudsprosessen for prosjekter som ønsker prispakker. Et booket møte registreres fortsatt under Møter.

Registreringen sender ingen melding eller bestilling til eksterne tjenester. Avtalen oppretter heller ikke automatisk et provisjonsgrunnlag under Salg og opptjening; dette er en separat flyt.

## Implementasjon

`POST /api/v1/projects/{project_id}/agreements` lagrer forhandlede beløp i øre som frittstående ordrelinjer uten produktreferanse. Engangspris og månedlig drift vises separat. Tilgang, sperrede kunder, kvalitetskontroll, aktive prosjekter og idempotens følger eksisterende ordresikkerhet.

Den eksisterende databasens statusoverganger utføres i én transaksjon, med dokumentasjon i historikken. Bekreftede priser er låst av både API og database. Det trengs ingen ny migrasjon utover eksisterende 0013. Backend må publiseres før frontend.

## Verifikasjon

- Backendtester dekker registrering uten produkter, prisgrunnlag, gjentatt innsending, dokumentasjon, tilgang og prisbeskyttelse.
- Nettlesertesten deaktiverer alle demoproduktene, registrerer en avtale og kontrollerer kundekortet på PC og mobil.
- Testene bruker testdatabase og demonstrasjon; ingen kundeavtaler opprettes i produksjon.
