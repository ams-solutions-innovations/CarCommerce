# Dražbe — kako delujejo

Stanje: december 2026. Dokument opisuje trenutno kodo. Starejše različice (hramba kupnine, Stripe
Connect, paketi 3 in 6 tednov) so v zgodovini gita in ne veljajo več.

## 0. Trenutno stanje

Dražbe so narejene za oba portala in **privzeto izklopljene**. Vklopi jih strežniška spremenljivka
`AUCTIONS_ENABLED=true`. Portal stanje prebere iz `GET /api/auctions/config`; drugega stikala ni.
Ko je izklopljeno, se portal obnaša kot prej, zapisi in plačila pa vrnejo 503.

Domena carcommerce.net ima še ločeno zaporo strani (`src/carPilot.js`). Dokler je tam `/drazbe`,
dražbe na tej domeni niso vidne niti z vklopljenim stikalom.

### 0.1 Pravila

| Pravilo | Vrednost |
| --- | --- |
| Objava, 7 dni | 49,99 €, zavezujoča pogodba je vedno vključena |
| Objava, 10 dni | 54,98 € |
| Kupčeva premija | 3 % končne cene, plača jo zmagovalec platformi |
| Kupnina | neposredno med kupcem in prodajalcem; platforma je ne prejme, ne hrani in ne nakazuje |
| Gotovina ob prevzemu | po izbiri prodajalca |
| Najnižja izklicna cena / korak | 50 € / 50 € |
| Podaljšanje | ponudba v zadnjih 2 minutah podaljša konec za 2 minuti (ne pri tihi) |
| Pred-dražba | 7 ali 10 dni predponudb, nato 2 uri žive faze |
| Tiha dražba | ponudbe, njihovo število in minimalna cena niso javni |
| Rok za plačilo objave | 24 ur, nato `expired`; plačilo je mogoče ponoviti |
| Preklic | prodajalec samo brez ponudb; administrator vedno, z razlogom |

### 0.2 Stanja

`awaiting_payment` → `active` → `ended`. Neplačana gre v `expired`, preklicana v `cancelled`.
Trajanje začne teči ob potrjenem plačilu. Oglas je med dražbo `active`, po prodaji `sold`, brez
prodaje ali po preklicu `expired`.

### 0.3 Kje je kaj

- **Baza**: `supabase/migrations/20261224090000_auction_settlement.sql`. Vsa pravila so v funkcijah,
  ki zaklenejo vrstico dražbe. Kliče jih samo strežnik (`service_role`), izjema so
  `admin_auctions`, `admin_cancel_auction` in `admin_close_auction` za administratorja z MFA.
- **API**: `server/src/routes/auctions.ts`, plačila `lib/stripe.ts` in `routes/webhooks.ts`,
  pošta `lib/auctionMail.ts`, opravila `lib/auctionJobs.ts`.
- **Portal**: `services/auctionService.js`, `pages/auction-live.js` (stran dražbe),
  `pages/drazbe-live.js` (seznam), `pages/create-listing.js` (objava),
  `components/myAuctions.js` (nadzorna plošča), `pages/admin.js` (`renderDrazbe`).

### 0.4 Zaključevanje

Opravila tečejo v procesu API-ja vsakih 30 sekund, dodatno jih sproži
`POST /internal/cron/close-auctions` z glavo `X-Cron-Secret`. Hkrati jih lahko izvaja več strežnikov:
vsaka dražba se zaključi natanko enkrat. Ponudba po roku je zavrnjena, tudi če opravilo zamuja.
Če je zmagovalec določen, nastaneta plačilo premije in obvestila v isti transakciji. Slike podpisov se
ob koncu izbrišejo, ostaneta vrsta in čas.

### 0.5 Plačila

Podatki kartice se vnašajo samo na strani Stripe Checkout. Plačano je nekaj samo po podpisanem
dogodku na `POST /webhooks/stripe`; naslov, na katerega se uporabnik vrne, ne dokazuje ničesar.
Potrebni dogodki: `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
`checkout.session.expired`, `charge.refunded`.

| Okolje | Ključ | Vedenje |
| --- | --- | --- |
| razvoj | ni | nič se ne zaračuna, dražba je označena kot TEST |
| razvoj | `sk_test_…` in skrivnost webhooka | prave testne strani Stripe |
| razvoj | `sk_live_…` | strežnik se ne zažene |
| produkcija | manjka ključ ali skrivnost | 503, nič se ne objavi |

Denar, ki pride brez podlage, ne šteje kot plačilo: `late_payment` (dražba je bila vmes preklicana,
vrnjena ali zagnana kot test), `second_payment` in `mismatch`. Zapiše se v `private.audit_log`, v
administraciji pa pri dražbi piše »Vrnite …« s sklicem Stripe. Vračilo naredi človek v Stripe;
dogodek `charge.refunded` opozorilo odstrani. Samodejnih vračil ni.

### 0.6 E-pošta

Vsa pošta gre prek Brevo. Vrste sporočil: presežena ponudba, dosežena meja, 24 ur in 1 uro pred
koncem, zmagovalec, prodano, neprodano, potrdilo o plačilu objave in premije, preklic, dnevni povzetek
novih dražb. Vsako sporočilo ima enolični ključ in gre v vrsto v isti transakciji kot dogodek.
Zavrnjeno sporočilo se poskusi največ petkrat. Če ponudnik ne odgovori, je stanje `uncertain` in se ne
ponovi, da nihče ne dobi dveh. Izven produkcije gre pošta samo na naslove v
`AUCTION_EMAIL_ALLOWLIST`; prazen seznam pomeni nikomur.

Obvestila o novih dražbah lahko vklopi samo prijavljen uporabnik za svoj potrjeni naslov. Odjava je
v vsakem povzetku in zahteva klik na strani.

### 0.7 Zasebnost

Javno so vidni samo znesek, čas in oznaka »Ponudnik N«. Minimalna cena, identiteta ponudnikov, tihe
ponudbe in podpisi niso dostopni ne prek API-ja ne neposredno prek Supabase ali Realtime. Kupec in
prodajalec dobita kontakt drug drugega šele po prodaji.

### 0.8 Vklop

1. Uporabite migracijo, nato objavite API in takoj zatem portal. Stara stran Dražbe v administraciji
   med migracijo in objavo portala ne dela.
2. Nastavite `AUCTIONS_ENABLED`, `PORTAL_URL_AVTO`, `PORTAL_URL_NAVTIKA`, `CRON_SECRET`; po potrebi
   `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` in `AUCTION_EMAIL_ALLOWLIST`.
3. V Stripe dodajte webhook z dogodki iz 0.5.

### 0.9 Preverjanje

`npm run test:migrations` (pravila, dovoljenja, hkratni zaključki in ponudbe ob roku, povrnitev),
`server/tests/auctions.test.ts`, `tests/unit/auction-view.test.js`, `tests/e2e/auctions.spec.js`.

### 0.10 Odprto

- Pravni pregled: besedilo pogodbe in ime v njem, pogoji uporabe, računi in DDV za objavo in premijo,
  odstop potrošnika, posredovanje kontaktov, hramba podpisov. `pravno-obvestilo.html` in
  `zasebnost.html` še omenjata hrambo sredstev pri dražbah, ki je ni.
- Zmagovalec, ki premije ne plača: ni roka, opomina ali prehoda na naslednjega ponudnika.
- Neprodanega oglasa ni mogoče ponovno objaviti z enim klikom.
