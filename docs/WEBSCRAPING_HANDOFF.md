# Samodejni zajem cen (Gume in deli)

Stanje: 2026-12-23. Uvoznik je zgrajen in preizkušen na lokalnih testnih straneh. Nobena resnična
trgovina še ni bila prebrana, ker nobeno dovoljenje še ni potrjeno.

## Za vklop je potrebno

1. Uporabiti migracijo `supabase/migrations/20261224100000_catalog_ingest.sql`, **preden** se objavita
   strežnik in portal. Migracija prekliče vse dosedanje odobritve virov.
2. Na strežniku nastaviti `CATALOG_IMPORT_ENABLED=true`. Brez tega se ne prebere nič.
3. Od trgovine dobiti pisno dovoljenje in naslov seznama izdelkov (Google Merchant XML ali CSV) ali
   zemljevida strani (sitemap), kjer imajo strani izdelkov podatke schema.org.
4. V adminu, *Zajem cen*: dodati trgovino, vpisati naslov in opombo o dovoljenju, odobriti, uporabiti
   *Preizkusi* (nič ne shrani) in nato *Zaženi zdaj*.

## Kako deluje

- Strežnik vsakih 10 minut pogleda, kateri vir danes še ni bil prebran. Isto naredi
  `POST /internal/cron/scrape-catalog` (`CRON_SECRET`), če se uporablja zunanji razporejevalnik.
- Odobritev se preveri pred vsako zahtevo in pred vsakim shranjevanjem. Sprememba domene, vrste ali
  naslova jo prekliče; ponudbe neodobrene trgovine takoj izginejo.
- Spoštuje se robots.txt, premor med zahtevami, 403/429/503 in Retry-After. Preusmeritve na drugo domeno ali
  zasebni naslov so zavrnjene. Prijava in piškotki se ne uporabljajo.
- Sprejete so samo nedvoumne cene v EUR. Izdelek se združi z obstoječim po GTIN, nato dimenziji, znamki in
  modelu gume ali po številki OEM in znamki; ob dvomu nastane nov izdelek.
- Samo popoln uspešen zajem odstrani ponudbe, ki jih v viru ni več. Če bi jih izginila več kot polovica, se
  ne odstrani nobena. Ponudbe, starejše od 7 dni, se ne prikažejo.
- Ročno vneseni ali popravljeni izdelki se ne prepišejo, skriti ostanejo skriti.

## Kje je koda

| Del | Mesto |
|---|---|
| Pravila, zaklep, zgodovina (`scraping_runs`) | `supabase/migrations/20261224100000_catalog_ingest.sql` |
| Branje, razčlenjevanje, zagon | `server/src/catalog/` |
| Posebnost ene trgovine | nov `CatalogAdapter` v `SPECIAL` (`server/src/catalog/run.ts`) |
| Admin API | `server/src/routes/catalog.ts` |
| Portal | `src/services/catalogService.js`, `parts.autohub.js`, `catalog.autohub.js`, `admin.js` |
| Testi | `supabase/tests/catalog_ingest.sql`, `server/tests/catalog-import.test.ts`, `tests/e2e/catalog.spec.js` |

## Omejitve

- Strani, ki ceno izrišejo šele z JavaScriptom in nimajo podatkov schema.org, niso podprte.
- Dimenzije v palcih in tovorne dimenzije brez razmerja (npr. 11R22.5) se preskočijo.
- Združljivost dela z vozilom se ne uvaža.
- Portal za plovila naloži največ 990 izdelkov naenkrat.
