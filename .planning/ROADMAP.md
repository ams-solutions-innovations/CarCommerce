# MojAvto.si Roadmap

Zadnja posodobitev: 23. 12. 2026, koda na veji `dev` (`cb55e9d`).

## Kje smo

Najprej mora vse delovati na dev, šele nato sledi produkcija.

| Del | Dev | Produkcija |
|---|---|---|
| CarCommerce: oglasi, iskanje, računi | deluje, objavljeno | nova koda čaka na objavo |
| Administracija in B2B | deluje na dev bazi | čaka |
| Dražbe | vklopljene, plačilo se simulira | izklopljene |
| Samodejni zajem cen | zgrajen, izklopljen, brez prave trgovine | izklopljen |
| MojaNavtika | samo samodejni testi, dev portala še ni | čaka |
| Klepet med kupcem in prodajalcem (faza 2) | ni začet | ni začet |

## Opravljeno do 23. 12. 2026

### Maj–september: temelji
- [x] Portal z usmerjevalnikom, seznam in podrobnosti oglasov, napredno iskanje, primerjava, priljubljeni
- [x] Faza 1: tehnični podatki izvedenk, uvoz iz Excela in samodejno izpolnjevanje oglasa
- [x] En izvorni projekt za dva portala: CarCommerce in MojaNavtika
- [x] Oddaja oglasa po korakih, nadzorna plošča, servisna knjižica, izračun stroškov lastništva (TCO)
- [x] Prva različica dražb, svetla in temna tema, prevodi

### Oktober–november: nova podoba in novo zaledje
- [x] Preimenovanje v CarCommerce in nova podoba, tudi za telefon
- [x] Prehod s Firebase na Supabase, Fastify API in Cloudflare
- [x] Nove strani za prijavo, registracijo in uvod

### December: priprava na zagon
- [x] Iskanje in štetje v bazi, metapodatki oglasov za iskalnike, zemljevid strani
- [x] Zaščita kontaktov prodajalca, omejitve zahtevkov, preverjanje proti robotom, preverjanje slik
- [x] Moderiranje prijav, preverjanje prodajalcev, vabila sodelavcem, dvostopenjska prijava za osebje
- [x] Popravljenih 7 blokatorjev iz analize 22. 12., med njimi pravi števec ogledov in revizijska sled
- [x] Vsa e-pošta gre prek Brevo; pravo sporočilo je dostavljeno

**Administracija in B2B**
- [x] Potrjevanje podjetij; sprememba naziva ali davčne številke zahteva novo potrditev
- [x] Profil podjetja, storitve, termini, povpraševanja in ocene po zaključeni rezervaciji
- [x] Uporaba na telefonu in s tipkovnico, pravilni šumniki pri uvozu CSV

**Dražbe**
- [x] Objava s plačilom, podpis, ponudbe v živo, samodejni zaključek, obvestila, preklic v administraciji
- [x] Celotna dražba uspešno izvedena na dev strežniku in v brskalniku

**Samodejni zajem cen**
- [x] Uvoz iz seznamov izdelkov in strani s podatki schema.org, samo iz odobrenih trgovin
- [x] Preizkušen na testnih straneh

**Registracija in prijava**
- [x] Zasebna in poslovna registracija ter prijava z Googlom preizkušene na dev portalu
- [x] Slovenska sporočila ob napačnem geslu in nepotrjenem naslovu
- [x] Opozorilo na nedokončan poslovni račun
- [x] Pojasnilo ob preklicu prijave z Googlom in ob potekli povezavi iz e-pošte

**Okolje**
- [x] Dev strežnik in dev portal sta povezana samo z dev bazo
- [x] CI in varnostni pregled ob vsakem pošiljanju na `dev`; za `cb55e9d` oba uspešna

## Naslednji koraki

### Zaključek na dev
- [ ] Registracija s pravim naslovom, da se potrdi dostava potrditvenega sporočila
- [ ] Prva registracija s povsem novim Googlovim računom
- [ ] Plačilo dražbe na pravi testni strani Stripe (potrebna sta testna ključa)
- [ ] Prvi zajem cen iz trgovine s pisnim dovoljenjem
- [ ] MojaNavtika: dev portal in ročni preizkus
- [x] MojaNavtika: pojasnilo ob preklicu prijave z Googlom

### Odločitve pred produkcijo
- [ ] Kaj sledi, če zmagovalec dražbe ne plača premije
- [ ] Vračilo stroška objave dražbe
- [ ] Računi in DDV
- [ ] Pravni pregled pogojev, pogodbe za dražbe, `zasebnost.html` in `pravno-obvestilo.html`
- [ ] Katere strani odpreti na carcommerce.net (`src/carPilot.js` zdaj skriva dražbe, B2B, najem in dele)
- [ ] MojaNavtika: barva glavnega gumba, oznaka HIN namesto VIN, »Hotel za gume« v meniju

### Objava v produkcijo
- [ ] Izbrati plačljiv paket za gostovanje strežnika
- [ ] Preveriti ključ Brevo na portalu in nastaviti spremljanje napak (Sentry)
- [ ] Urediti ime aplikacije ali lastno domeno na Googlovi strani za prijavo
- [ ] Namestiti preostale migracije: `20261223090000`, `20261224090000`, `20261224100000`, `20261224110000`, `20261224120000`, `20261224130000`
- [ ] Objaviti API, takoj zatem portala

Podrobnosti: [dražbe](../docs/AUCTIONS_HANDOFF.md), [zajem cen](../docs/WEBSCRAPING_HANDOFF.md), [varnost](../docs/SECURITY_ROADMAP.md).

---

## Phase 1: Vehicle Taxonomy Technical Specifications

**Goal:** Extend the taxonomy system so each trim/variant contains structured technical specs that auto-fill during listing creation. Deliver updated JSON schema, Excel import templates, admin CRUD UI, and listing auto-population.

**Requirements:** REQ-001 through REQ-010

**Phase directory:** 01-taxonomy-tech-specs

**Plans:** 4 plans

Plans:
- [x] 01-01-PLAN.md — JSON schema migration: object variants + normalizeTrimEntry helper
- [x] 01-02-PLAN.md — Excel templates (3 per category) + import pipeline validation
- [x] 01-03-PLAN.md — Admin CRUD table with sort/filter/pagination + edit/add modals
- [x] 01-04-PLAN.md — Listing creation auto-fill from taxonomy on trim selection

### Phase 2: Buyer-Seller Messaging: In-platform chat between buyers and sellers so deals can happen without exposing phone/email. Includes Firestore conversations + messages collections with security rules, chat UI (thread list + thread view) wired into listing Contact seller button, unread badge in header and dashboard, block/report user actions, server-side rate limiting and basic profanity/abuse filtering, and email fallback notification when message is unread > 1h. Exit criteria: two test users can negotiate end-to-end without exchanging contact details.

**Goal:** [To be planned]
**Requirements**: TBD
**Depends on:** Phase 1
**Plans:** 0 plans

Plans:
- [ ] TBD (run /gsd-plan-phase 2 to break down)
