# Načrt izvedbe: od dev različice do javnega zagona

Pripravljeno 24. 12. 2026 po pregledu veje `dev` (`b7e0b09`), objavljenih strani in javno dostopnega dela obeh baz. Do 26. 12. dopolnjeno po odpravljanju napak (naloga 1.11), objavi varnostnega popravka (naloga 0.8), prvi objavi na dev s skripto (naloga 1.10), vnosu testnih podatkov (naloga 1.8) in popravkih napak, ki so jih ti razkrili (nalogi 1.13 in 1.14), ter ureditvi filtrov (naloga 1.12).

**Končni cilj** (povzet po [ROADMAP](../.planning/ROADMAP.md)): CarCommerce in MojaNavtika sta javno odprta z vsemi zgrajenimi funkcijami. Ljudje kupujejo in prodajajo prek oglasov in klepeta, podjetja vodijo zalogo in rezervacije, portal zasluži z izpostavitvijo oglasov, paketi in dražbami. Gostovanje, pošta, izdajanje računov in pravna besedila so urejeni.

## Najprej, še ta teden

Teh šest stvari čaka na vas. Prve tri so nujne.

1. **Paket na Railway.** Preizkusno obdobje se izteče najpozneje 6. 1. 2027. Brez paketa se produkcijski in dev API ustavita, po izteku pa je treba oba znova objaviti (naloga 0.1).
2. **Nabiralnik za `info@carcommerce.net`.** Izberite nabiralnik, ki naj sprejema pošto za ta naslov. Zapise v DNS pripravi Claude (naloga 0.2).
3. **Ročni preizkus na dev.** Vse novo je od 25. 12. na https://dev.carcommerce-site.pages.dev, skupaj s testnimi dražbami, najemi, podjetji in deli (naloga 1.8). Registrirajte se s pravim naslovom in objavite oglas s fotografijami (naloga 1.7).
4. **Paket Supabase za produkcijo.** Izberite takega z dnevnimi varnostnimi kopijami (naloga 0.5).
5. **Javna kopija portala na GitHub Pages.** Potrdite, da jo ugasnemo (naloga 0.6).
6. **Pravnik in računovodja.** Pošljite jima vprašanja s konca dokumenta, ker od odgovorov so odvisne faze 4, 5 in 6.

## Stanje danes

**Deluje** (preverjeno od 24. do 26. 12.)

- Vsi samodejni testi na čisti kopiji: 114 enotnih, 79 za API, 395 v brskalniku, 4 za zaščito pred roboti, migracije z vračanjem, gradnja obeh portalov in iskanje po 10.000 oglasih. Od 25. 12. so zeleni tudi na GitHubu, na `dev` in na `main`.
- Oba produkcijska portala, produkcijski API in dev okolje se odzivajo. Portala od 25. 12. tečeta na novi izdaji z varnostnim popravkom (naloga 0.8).
- Oglasi, iskanje, uporabniški računi, administracija, podjetja, rezervacije in dražbe so zgrajeni in na dev vklopljeni.

**Manjka**

- Veja `main` zaostaja za `dev` za več kot 35 commitov, produkcijski bazi manjka šest migracij. Na obeh portalih je 0 oglasov.
- Popravki iz nalog 0.7, 1.1–1.11, 1.13 in 1.14 so od 25. 12. na dev portalu, filtri in polje »Mesto« na CarCommerce (naloga 1.12) od 26. 12. V produkcijo pridejo s fazo 2.
- Klepet ni začet. Sporočilo z oglasa prodajalec dobi po e-pošti, za povpraševanja podjetjem, rezervacije in shranjena iskanja pa se pošta ne pošilja.
- Računov za plačila portal ne izdaja, plačila pa delujejo samo kot simulacija pri dražbah na dev.
- MojaNavtika nima dev portala, lastne domene in kontaktnega obrazca.
- Napak pri obiskovalcih ne spremlja nihče, ker Sentry na objavljenih portalih ni nastavljen.

## Pregled faz

| Faza | Kaj dobite | Začne se po | Obseg kode | Vaš del |
|---|---|---|---|---|
| 0 | Produkcija ostane živa in nadzorovana | takoj | majhen | paketi, nabiralnik |
| 1 | Vse za prvega prodajalca deluje na dev | takoj | srednji | ročni preizkusi |
| 2 | Nova koda v produkciji, prvi pravi oglasi | 0 in 1 | majhen | potrditev objave, prvi oglasi |
| 3 | Klepet, obvestila, potek in podaljšanje oglasa | 2 | velik | rok trajanja oglasa |
| 4 | Podjetja, najem in rezervacije so odprti | 2, bolje 3 | velik | pogoji za podjetja, 3 pilotna podjetja |
| 5 | Plačila, računi, plačljiva izpostavitev in paketi | 2 in računovodja | srednji | cene, Stripe, storitev za račune |
| 6 | Dražbe in primerjava cen v živo | 5 in pravnik | srednji | pravila dražb, prva trgovina |
| 7 | MojaNavtika kot samostojen portal | 2, vzporedno s 3–6 | srednji | domena, prvi oglasi plovil |
| 8 | Čiščenje, varnost in rast | sproti po 3 | sproti | izbira prednosti |

Koledar bodo bolj kot koda določali odločitve, pravnik, računovodja, Stripe in prva trgovina. Za primerjavo: dražbe so bile od baze do vmesnika narejene med 22. 12. zvečer in 23. 12. zjutraj.

---

## Faza 0: Produkcija ostane živa

**Cilj:** API ne ugasne, pošta prispe, napake opazimo sami in podatke znamo obnoviti.

- [ ] **0.1 Paket na Railway** (vi), najpozneje do 6. 1. 2027. Hobby stane 5 $ na mesec, Pro 20 $. Naročnina pokrije enako vrednost porabe, presežek se doplača. Predlog: Hobby, ki pokrije sedanjo porabo. Brezplačni paket za produkcijo ni primeren: strežnik brez prometa zaspi, ob porabljenih 5 $ pa se ustavi do naslednjega meseca.
- [ ] **0.2 Prejem pošte na `info@`** (vi izberete nabiralnik, Claude pripravi zapisa DNS, MX in SPF). Predlog za začetek: brezplačno posredovanje v Cloudflare na nabiralnik, ki ga že berete. Posredovanje pošto samo sprejema, za odgovarjanje z `info@` pozneje dodajte pravi nabiralnik.
- [ ] **0.3 Ključ Brevo na portalu** (vi vnesete ključ, Claude preveri dostavo). Brez njega se sporočila iz kontaktnega obrazca shranijo za 30 dni, obvestila o njih pa nihče ne dobi (`infra/portals/README.md`).
- [ ] **0.4 Spremljanje** (vi odprete projekt Sentry, Claude ga poveže). Dodati še zunanje preverjanje API in obeh portalov z obvestilom ob izpadu.
- [ ] **0.5 Varnostne kopije** (vi paket, Claude preizkus obnovitve). Izbrati paket z dnevnimi kopijami, opisati in preizkusiti obnovitev ter rok hrambe kopij uskladiti s politiko zasebnosti (30 dni).
- [ ] **0.6 Ugasniti kopijo na GitHub Pages** (vi potrdite, Claude izvede). `ams-solutions-innovations.github.io/CarCommerce/` je ostala od preizkusov, odpira tudi dele, ki na carcommerce.net še niso odprti, in vsebuje vzorčne podatke. Najprej je treba od nje ločiti preverjanje pred objavo (`infra/portals/check-release.mjs`), nato njen naslov odstraniti iz dovoljenih izvorov API.
- [x] **0.7 Popraviti rdeči CI.** Od 25. 12. je zelen na `dev` in na `main`. Vzrok, potrjen z meritvijo: temo in portal je stran izvedela šele po prvem izrisu, zato se je ob vsakem nalaganju 0,3 s prelivala iz drugih barv in test je meril vmes. Zdaj oboje velja že pred prvim izrisom. Brez zelenega CI portalov ni mogoče objaviti.
- [x] **0.8 Varnostni popravek objavljenih portalov.** Objavljen 25. 12. na obeh portalih in na kopiji na GitHub Pages (`9e1c72b` na `main`), preverjen na živih datotekah. Z izdajo so šle v živo tudi spremembe videza z 21. in 22. 12. Iz strežnika na `main` je odstranjen Resend, strežnik v produkciji pa ostaja stari do naloge 2.5. Prejšnji različici sta `eeba491d-aa82-4248-97d2-684c8d204378` (CarCommerce) in `56d3c9ed-a627-4a4b-a277-96e9d0e6542d` (MojaNavtika). Vrnitev nanju bi popravek razveljavila, postopek je v `infra/portals/README.md` (račun Cloudflare: AMS Solutions).

**Končano, ko:** je varnostni popravek objavljen, paket plačan, sporočilo z zunanjega naslova pride v nabiralnik, testna napaka se pojavi v Sentry, obnovitev baze je preizkušena in CI je zelen.

## Faza 1: Zaključek na dev

**Cilj:** vse, kar vidi prvi zasebni prodajalec, deluje na obeh portalih in je preizkušeno ročno.

Popravki iz tega pregleda (Claude)

- [x] **1.1 Skriti plačilna podatka oglasa.** Stolpca `paid_amount` in `payment_ref` je lahko prebral vsak. Bila sta prazna in nihče ni pisal vanju, zato ju migracija `20261224110000` odstrani. Če bi v njima našla podatke, se ustavi. Faza 5 za plačila izpostavitve naredi zaščiteno tabelo, kot jo dražbe že imajo.
- [x] **1.2 Skriti sponzoriranje v administraciji.** Baza od migracije `20261217142800` zavrne vsako spremembo sponzoriranja, tudi administratorjevo, zato gumbi niso delovali in so odstranjeni. Prvotni zapis, da tak oglas iz administracije izklopi iskanje v bazi, ni držal. To bi se zgodilo šele, ko bo izpostavitev nastavil strežnik (`src/services/marketplacePage.js:51`), zato jo naloga 5.4 najprej uredi v bazi.
- [x] **1.3 Popraviti besedila, ki ne držijo.** Domača stran je obljubljala oceno cene »pri vsakem oglasu« in zgodovino vozila. Ocena obstaja le ob dovolj primerljivih oglasih, servisna zgodovina le, če jo vnese servis. Pogoji MojaNavtike, politika zasebnosti in stran izklopljene dražbe so omenjali hrambo kupnine, ki je portal ne izvaja. Datum veljavnosti na pravnih straneh ostaja 14. 11. 2026, dokler besedil ne potrdi pravnik (2.2).
- [x] **1.4 Pojasnilo ob preklicani prijavi z Googlom.** Google je človeka na MojaNavtiki vrnil na domačo stran, ki o preklicu ni povedala ničesar. Enako je bilo na obeh portalih pri prijavi v pojavnem oknu in pri oddaji oglasa. Zdaj se odpre stran za prijavo s pojasnilom.
- [x] **1.5 Dopolniti izvoz osebnih podatkov.** Funkcija `my_data_export` (migracija `20261224120000`) doda dražbe, ponudbe, podpise, plačila, kontakte oglasov, servisne vnose, oddane prijave, ocene prodajalcev in omejitve objav, brskalnik pa storitve, zalogo in hrambo pnevmatik poslovnih računov. Izvoz ne vključi prijav drugih uporabnikov zoper prodajalca, števcev zlorab, čakajoče pošte, dnevnika administratorjev in tehničnih podatkov o prijavah v račun (naslov IP, brskalnik).
- [x] **1.11 Odpraviti napake iz pregleda vseh strani.** Popravljeno v kodi 24. in 25. 12. na obeh portalih, pomembnejše varujejo novi testi:
  - **Zagon:** oba portala sta pred prvim prikazom čakala na dva tuja strežnika z ikonami. Dokler eden od njiju ni odgovoril, je stran ostala prazna. Zdaj se odpreta brez njiju. Ko baza dolgo ne odgovori, prijavljen uporabnik vidi znak nalaganja namesto prazne strani. Stran, ki jo človek zapusti, preden se naloži njena koda, se ne izriše več čez naslednjo.
  - **Varnost:** besedila iz naslova strani, oglasov in vnosov uporabnikov se na obeh portalih povsod izpišejo z enako zaščito.
  - **Račun:** registracija na MojaNavtiki ni povedala, da je treba potrditi e-naslov, podatki podjetja pa so se ob njej izgubili. Zdaj portala uporabljata isto pot, po prijavi pa se človek vrne na stran, s katere je prišel.
  - **Oddaja oglasa:** urejanje je del podatkov spremenilo ali izbrisalo, zavrnjena shranitev je zavrgla spremembe, pri motorjih, kombijih in strojih pa je obrazec ponujal samo znamke avtomobilov.
  - **Iskanje:** večina filtrov za plovila, iskanje po kraju, filter trgovcev in »Vsi oglasi prodajalca« niso delovali. Iskanje opreme je videlo samo oglase med najnovejšimi.
  - **Filtri ob rezultatih:** »Novo vozilo«, »Testno vozilo«, barva »Drugo«, vrste hibridov ter tipi gospodarskih vozil, strojev in avtodomov niso našli ničesar. Sprememba enega filtra je tiho izbrisala izbire iz naprednega iskanja. Izbrana cena plovila v ozkem polju ni bila berljiva.
  - **Stran prodajalca:** oglasov ni pokazala, čim je imel eden od njih 0 km. Na MojaNavtiki je imela kartice in filtre za avtomobile. Zdaj uporablja iste kartice in pravila kot iskanje.
  - **Meni in seznami znamk:** povezava v meniju CarCommerce ni naredila nič, če je bila ista stran že odprta, npr. »Motorna kolesa« med naprednim iskanjem avtomobilov. »Žive dražbe« in »Tihe dražbe« sta vedno pokazali vse. Seznam znamk, ki se je naložil prepozno, je izbrisal izbiro ali pokazal znamke druge vrste vozil.
  - **Zemljevid podjetij na MojaNavtiki:** ko je obiskovalec dovolil lokacijo, je ostal le krog 20 km, največ 50, zato človek iz Ljubljane ni videl nobene marine. Zdaj so vidne vse, razvrščene po razdalji. Seznam ne čaka več na zemljevid s tujega strežnika.
  - **Prikaz oglasa:** strani so kazale podatke in ocene cen brez podlage, natisnjene strani so bile prazne. Gumbi in dražbe so med nalaganjem kazali 0 zadetkov. Izračuna stroškov na MojaNavtiki ni več, ker je tudi za čoln računal z avtomobilsko porabo, 15.000 miljami na leto in avtomobilskim zavarovanjem.
  - **Dražbe:** zavihki na strani dražbe so vodili na domačo stran in zavrgli vneseno ponudbo, napredno iskanje je izpustilo del izbranih filtrov, v temni temi del besedila ni bil viden.
  - **Berljivost in tipkovnica:** prebledo besedilo je popravljeno povsod razen na glavnih gumbih (7.2). Okna se zaprejo s tipko Esc, okno za financiranje tipkovnice ne ujame več, glava strani ne prekrije polja, na katero skočite s tipkovnico.
  - **Shranjeni oglasi:** oglas, shranjen s svoje strani, ni nikoli javil nižje cene. Srce je ostalo polno tudi, ko shranjevanje ni uspelo.
  - **Sporočila o napakah:** nekaj neuspelih dejanj ni povedalo ničesar, druga so izpisala angleško tehnično besedilo. Podjetjem je portal skrival razlog, zaradi katerega je strežnik zavrnil spremembo.
- [x] **1.12 Filtri, ki nikoli nič ne najdejo.** Urejeno in objavljeno na dev 26. 12.: vozila (`e584ca8`), plovila in kraj (`b1ebd71`). MojaNavtika nima dev portala, zato plovila v živo še niso preizkušena.
  - **Dodano v obrazec za oglas:** poreklo, vrsta vlečne kljuke, trajanje garancije in tovarniška garancija (tudi pri dražbah in za fizične osebe), pogon motornega kolesa, karoseriji »Športni avto« in »Drugo«, manjkajoče vrste motornih koles, snemljiv bivalnik ter manjkajoče oblike motorja, emisijski razredi in polnjenje iz navadne vtičnice.
  - **Odstranjeno iz iskanja:** dnevna registracija, garažirano, nekadilsko, etanol, EREV, takt motornega kolesa, IMU s povezanimi zavorami ter tisti materiali notranjosti in vrste klimatske naprave, ki jih obrazec ne pozna. Stare povezave in shranjena iskanja s temi izbirami še delujejo.
  - Nov test za vsako izbiro v iskanju vozil preveri, da lahko najde vsaj en oglas.
  - **Plovila:** v obrazec je dodanih vseh 15 podatkov, po katerih je iskanje že filtriralo: kategorija CE, največje število oseb, plačan DDV v EU, prikolica, kobilica in glavno jadro, material tubusov in dno gumenjaka, sedeži in polnjenje vodnega skuterja ter takt, dolžina noge, zagon, upravljanje in trim izvenkrmnega motorja. Vsak je neobvezen in se vpraša samo pri svoji vrsti plovila. Oglas in dražba jih pokažeta, filter pa vrne samo oglase, ki podatek imajo. Nič ni odstranjeno.
  - **Mesto (CarCommerce):** obrazec ima neobvezno polje »Mesto«. Iskanje po razdalji računa od mesta, če je na seznamu krajev, sicer od središča regije.
- [x] **1.13 Popraviti prikaz, ki so ga razkrili testni podatki.** Popravljeno in objavljeno na dev 25. 12. (`99ec145`):
  - **Kartice oglasov:** pri vseh je pisalo »Zasebni prodajalec«. Zdaj je pri podjetjih izpisano ime podjetja.
  - **Oglas potrjenega podjetja:** namesto »Identiteta ni preverjena« piše »Potrjeno podjetje« s povezavo na profil. Velja samo za podjetja, ki jih je potrdil administrator.
  - **Gume:** obrazec je vprašal samo »Cena«, stran za gume pa je znesek pokazala kot ceno za kos in ga pomnožila s 4. Zdaj obrazec vpraša za ceno kosa in sproti izpiše ceno kompleta, na strani z gumami in v oglasu pa sta prikazani obe. Komplet upošteva vpisano število gum.
  - **Seznam dražb:** moč je v kW in KM, gorivo je »Bencin« in ne »Petrol«, med znamkami so samo znamke izbrane vrste vozil. Domet električnih vozil je viden.
  - **Naslovi oglasov:** model se ne ponovi več, npr. »Mercedes-Benz GLC GLC 220 d«. Že objavljen oglas dobi nov naslov, ko ga prodajalec znova shrani.
  - **Najdeno med preverjanjem:** oglas za gume, del ali opremo je imel na svoji strani v naslovu samo znamko, zraven letnik, ki ga prodajalec ni vpisal, in med podobnimi oglasi avtomobile. Urejanje takega oglasa se je začelo na napačnem koraku. V temni temi na strani dražb izbire pri obveščanju ni bilo mogoče prebrati.
- [x] **1.14 Manjše napake, najdene ob pregledu na dev.** Popravljeno in objavljeno na dev 25. 12. (`8f405fb`). Prve štiri so bile na CarCommerce:
  - **Hitra sprememba cene:** okno na nadzorni plošči prodajalca je spremenilo samo redno ceno, zato so kupci še naprej videli staro znižano. Zdaj ponudi obe ceni, na plošči pa je znižana cena s prečrtano redno. Pri oglasu s »Cena na vpogled« vpisana cena postane vidna kupcem.
  - **Datum objave:** na strani oglasa je izpisan, npr. »2020 · Objavljeno 20. dec. 2026«.
  - **Vrsta podjetja:** vsako podjetje je bilo označeno kot »Avtohiša«, tudi vulkanizer ali servis. Zdaj piše »Podjetje«.
  - **Kartica dražbe:** podjetje ima svojo ikono. Znaka potrjenega prodajalca kartica ne bere več iz podatkov oglasa.
  - **Najdeno med preverjanjem:** »Označi kot prodano« (na obeh portalih) in hitra sprememba cene sta v bazi izpraznila stolpec s fotografijami oglasa. Kupci so fotografije še videli, na dev pa ni prizadet noben oglas. Popravljen je strežnik, zato pride popravek v produkcijo s fazo 2. Sporočilo o napaki v oknih je zdaj berljivo tudi v temni temi.

Preizkusi (vi in Claude)

- [ ] **1.6 Dev portal za MojaNavtiko** in ročni pregled na računalniku in telefonu.
- [ ] **1.7 Registracija s pravim naslovom** in prva prijava s povsem novim Googlovim računom.
- [x] **1.8 Testni podatki na dev.** Od 25. 12. je tam 6 izmišljenih potrjenih podjetij, 17 oglasov (prodaja, najem, gume, deli, oprema), 5 dražb in 12 izdelkov v primerjavi cen. Imena in naslovi se začnejo z `[DEV QA]`. `node scripts/dev-data.mjs add` jih doda ali postavi na novo, `node scripts/dev-data.mjs remove` jih odstrani. Oboje izbriše tudi, kar so na njih naredili preizkuševalci. Dražbe se končajo med 28. 12. 2026 in 29. 1. 2027. Strani so pregledane brez prijave, na računalniku in v velikosti telefona. Plovil ni, ker MojaNavtika nima dev portala (1.6). Administracije na dev še ni mogoče preizkusiti, ker tam nihče nima pravic administratorja.

Postopek (Claude)

- [x] **1.9 Migracije v CI.** Od 25. 12. GitHub ob vsakem pošiljanju preizkusi vse migracije, pravila dostopa in vračanja. Preizkus sočasnih ponudb ni več odvisen od hitrosti zagona programov.
- [x] **1.10 Ena skripta za objavo na dev.** Prva prava objava je 25. 12. uspela v manj kot dveh minutah: tri migracije, API in portal CarCommerce (`e8ac609`). Istega dne sta sledili objavi popravkov iz nalog 1.13 (`99ec145`) in 1.14 (`8f405fb`). Prejšnji različici sta `2c82e4e2` (API na Railway) in `eb2d1d6d` (portal na Cloudflare). Skripta zdaj dlje čaka na povezavo, ker se je nalaganje portala zaradi počasne povezave enkrat ustavilo. `npm run release:dev` objavi poslano vejo `dev`: najprej migracije, nato API in portal CarCommerce. Nastavitve za dev vsili, gradnjo s produkcijskim naslovom zavrne in se ob prvi napaki ustavi. `npm run check:dev` portal samo zgradi in pregleda. Navodila so v `infra/README.md`.
- [x] **1.15 Testi na GitHubu, ki se ne končajo.** Popravljeno 25. 12. (`e300065`). `security.test.ts` je zagnal aplikacijo z razvojnim izpisom dnevnika v ločeni niti, ta pa je na Linuxu včasih preprečila konec programa (3 od 32 ponovitev). V testih je izpis zdaj izklopljen in končalo se je vseh 96 ponovitev. Objavljenega strežnika to ni zadevalo. Vsako preverjanje na GitHubu ima časovno omejitev, strežniški testi pa ob njej izpišejo, katera datoteka se ni končala.

**Končano, ko:** je CI zelen in oseba zunaj projekta na telefonu brez pomoči na obeh portalih ustvari račun, objavi oglas s fotografijami, najde drugega, piše prodajalcu in svoj oglas izbriše.

## Faza 2: Prva objava v produkcijo

**Cilj:** nova koda teče na obeh portalih in carcommerce.net ima prve prave oglase.

**Predlagano odstopanje od ROADMAP:** objava ne čaka na preizkus plačila v Stripe in prvi uvoz cen. Dražbe in uvoz cen ostanejo v produkciji izklopljeni, na carcommerce.net pa ostanejo skrite tudi strani za podjetja, najem in dele.

- [ ] **2.1 Pot nazaj** (Claude): zapisane trenutne različice strežnika in portalov, kopija produkcijske baze. Portala zdaj tečeta na `f8f118d1-0a84-4ea0-aa65-b40d761d7360` (CarCommerce) in `ff3fa6d5-4c09-40be-87f7-e47ae41d940b` (MojaNavtika).
- [ ] **2.2 Pravna besedila za pilot** (vi in pravnik, Claude vnese). Dopolniti sedež podjetja v pravnem obvestilu, pregledati pogoje, `zasebnost.html` in `pravno-obvestilo.html` ter na MojaNavtiki dodati potrditev pogojev pri registraciji z Googlom, kot je že na CarCommerce.
- [ ] **2.3 Združitev `dev` v `main`** (vi potrdite) z zelenim CI. Na `main` sta dva commita, ki ju `dev` nima (naloga 0.8). Veja `dev` vse iz njiju že vsebuje, zato se v celoti obdrži `dev` (`git merge -s ours`). Navadna združitev bi sedem datotek pokvarila s podvojenimi uvozi, to je preverjeno s poskusom.
- [ ] **2.4 Migracije** `20261223090000`, `20261224090000`, `20261224100000`, `20261224110000`, `20261224120000` in `20261224130000`. Produkcija jih še nima. Na dev so nameščene vse. Brez zadnje portal deluje, vendar oglase s ceno po dogovoru na MojaNavtiki razvrsti med najcenejše, delovnih strojev pa ne najde med gospodarskimi vozili.
- [ ] **2.5 Objava API, takoj zatem obeh portalov.** S tem se popravi tudi MojaNavtika, ki ima zdaj v glavi logotip CarCommerce, glavni naslov pa bel na svetlem ozadju. Strežnik pošto pošilja samo še prek Brevo in se brez njegovega ključa ne zažene, zato prej preveriti, da je ključ v produkciji.
- [ ] **2.6 Googlova stran za prijavo:** ime aplikacije ali lastna domena (vi in Claude).
- [ ] **2.7 Preizkus v produkciji** s pravim uporabniškim računom: registracija, oglas s fotografijami, stik, prijava oglasa, izbris.
- [ ] **2.8 Prvi oglasi** (vi). Predlog: vsaj 50 pravih oglasov, preden portal oglašujete. Pomaga uvoz »Že imate oglas?«, če ima produkcijski strežnik ključ Gemini (ni preverjeno).
- [ ] **2.9 Iskalniki** (Claude): strukturirani podatki o vozilih, ki jih zdaj ni, in zemljevid strani za MojaNavtiko. Zemljevid za CarCommerce ob vsakem klicu bere API po 50 oglasov, zato potrebuje predpomnilnik.
- [ ] **2.10 Merjenje obiska** (vi odprete projekt PostHog, Claude ga poveže). Brez tega ne vemo, koliko ljudi pride in kje odnehajo.

**Končano, ko:** prodajalec, ki ga ne poznate, sam objavi oglas in dobi pravo povpraševanje, 14 dni pa ni kritične napake.

## Faza 3: Klepet, obvestila in trajanje oglasa

**Cilj:** kupec in prodajalec se dogovorita na portalu in nihče ne zamudi sporočila. To je »Phase 2« iz ROADMAP, opis tam še omenja Firestore, gradimo pa na Supabase.

Klepet

- [ ] **3.1 Baza:** pogovori, sporočila, blokade in prijave s pravili dostopa.
- [ ] **3.2 API:** pošiljanje z omejitvijo hitrosti in osnovnim filtrom zlorab.
- [ ] **3.3 Vmesnik:** seznam pogovorov, pogovor, gumb v oglasu, število neprebranih v glavi. Zavihek »Sporočila« v nadzorni plošči je zdaj prazen.
- [ ] **3.4 E-pošta,** ko sporočilo ni prebrano eno uro.
- [ ] **3.5 Zasebnost:** klepet v izvozu podatkov in izbrisu računa, rok hrambe v politiki zasebnosti. Izvoz zdaj zajame tudi sklope z več kot 1000 vrsticami.

Obvestila

- [ ] **3.6 Povpraševanja in rezervacije.** Podjetje o novem povpraševanju ne dobi e-pošte, stranki pa ne o oddani, potrjeni ali odpovedani rezervaciji.
- [ ] **3.7 Shranjena iskanja in padci cen.** Nastavitev obstaja, pošiljanja ni (`src/pages/onboarding.autohub.js:123`).
- [ ] **3.8 Skupna čakalna vrsta za pošto** po vzoru tiste pri dražbah.

Trajanje oglasa

- [ ] **3.9 Potek, opomnik, podaljšanje in začasna ustavitev.** Običajen oglas zdaj nikoli ne poteče, API pa sprejme samo spremembo v »prodano« (`server/src/routes/listings.ts:171`). Predlog: 60 dni z brezplačnim podaljšanjem.
- [ ] **3.10 Ponovna objava po neuspeli dražbi.** Oglas zdaj ostane zaprt.
- [ ] **3.11 Osnutki na računu** namesto samo v zavihku brskalnika ter pravi števci shranitev in povpraševanj, ki zdaj vedno kažejo »—«. Kdor oglas napiše pred registracijo in potrditveno povezavo iz e-pošte odpre v novem zavihku, tam osnutka nima.

**Končano, ko:** se dva testna uporabnika dogovorita za nakup brez izmenjave kontaktov, neprebrano sporočilo pride po e-pošti in potekel oglas se podaljša z enim klikom.

## Faza 4: Podjetja, najem in rezervacije

**Cilj:** prava podjetja vodijo zalogo, povpraševanja in termine na portalu.

- [ ] **4.1 Uvoz zaloge.** Zdaj se ustavi po 5 oglasih na uro, tudi pri potrjenih podjetjih, sprejme samo lasten zapis JSON in ne prenese fotografij. Predogled od 24. 12. pokaže vse pomanjkljivosti, tudi pri plovilih, oglasi pa se objavijo v imenu podjetja in ne več kot zasebni. Dodati še izjemo za potrjena podjetja, CSV in fotografije prek povezav.
- [ ] **4.2 Povezava zaloge in oglasa.** Gumb »Objavi javni oglas« odpre prazen obrazec (`src/pages/b2b-inventory.js:49`). Prenesti podatke in uskladiti stanje.
- [ ] **4.3 Stran za najem** na CarCommerce je razen testnih podatkov vedno prazna, ker obrazec avtomobila ne zna oddati v najem (`src/config/platform.js:26`). Nalaganje in kartice so popravljeni, odločiti pa je treba (vi): dodati najem v obrazec ali strani `/najem` in `/iskanje-najem` skriti. Če ostaneta, je treba filtre uskladiti s podatki iz obrazca, ker SUV, avtodom, kraj in vsa goriva razen bencina zdaj ne najdejo ničesar. Stran oglasa pri najemu pokaže samo znesek, brez »na dan«, varščine in pogojev.
- [ ] **4.4 Odgovor na povpraševanje v klepetu** namesto v zunanjem poštnem programu.
- [ ] **4.5 Naročila gum:** baza in funkcije obstajajo, strani ni. Dokončati ali odstraniti (vaša odločitev).
- [ ] **4.6 Preverjanje podjetij:** oddaja dokazil in preverjanje davčne številke.
- [ ] **4.7 Zemljevid po naslovu.** Točka je zdaj v središču kraja.
- [ ] **4.8 Pogoji za poslovne uporabnike** (pravnik), nato odpiranje strani v `src/carPilot.js`.

**Končano, ko:** imajo tri prava podjetja objavljeno zalogo in brez pomoči potrdijo rezervacijo ter odgovorijo na povpraševanje.

## Faza 5: Plačila, računi in izpostavitev

**Cilj:** portal zakonito zaračuna prvo storitev.

- [ ] **5.1 Računi** (računovodja in vi). FURS med plačila z gotovino šteje tudi plačilo s kartico, zato mora biti tak račun davčno potrjen. Izbrati storitev za račune, ki to zna in ima API. Za račune med podjetji bo od 1. 1. 2028 obvezen e-račun.
- [ ] **5.2 Stripe** (vi): potrjen račun podjetja, testna ključa za dev, pozneje produkcijski ključ.
- [ ] **5.3 Splošna plačila** (Claude). Potrditev plačila zdaj obdela samo dražbe. Dodati izpostavitev, pakete, vračila in izdajo računa.
- [ ] **5.4 Plačljiva izpostavitev:** razvrščanje v bazi, vidna oznaka in samodejni potek. Iskanje zdaj datuma poteka ne preveri. Vklopiti možnosti, ki imajo pri oddaji oglasa napis »Kmalu«.
- [ ] **5.5 Paketi in omejitve.** Meja 5 oglasov za zasebnike je zdaj samo obvestilo, strežnik je ne uveljavlja (`src/utils/paywall.js`).

**Končano, ko:** uspe celotna pot: plačilo, davčno potrjen račun, izpostavljen oglas, samodejni potek in vračilo.

## Faza 6: Dražbe in primerjava cen v živo

Dražbe

- [ ] **6.1 Pravila** (vi in pravnik): kaj sledi, če zmagovalec ne plača premije, in kdaj se vrne strošek objave.
- [ ] **6.2 Neplačana premija v kodi:** rok, opomnik, naslednji ponudnik ali ponovna objava, omejitev ponudnika. Zmagovalec zdaj dobi eno sporočilo, če ne plača, pa se ne zgodi nič več.
- [ ] **6.3 Poročanje po DAC7** (davčni svetovalec). Po navodilih FURS stran, ki samo oglašuje, ni platforma. Pri odstotni proviziji pa se šteje, da je znesek posla znan, zato 3 % premija verjetno pomeni letno poročanje o prodajalcih do 31. januarja. Dražba zdaj naslova, davčne številke in datuma rojstva prodajalca ne zbira.
- [ ] **6.4 Pravni pregled** pogojev, pogodbe, podpisa in izmenjave kontaktov.
- [ ] **6.5 Preizkus:** celotna dražba na testni strani Stripe, nato tri prave dražbe z znanimi prodajalci.

Primerjava cen

- [ ] **6.6 Prva trgovina** (vi): pisno dovoljenje in naslov seznama izdelkov.
- [ ] **6.7 Prvi uvoz na dev,** 7 dni dnevnega osveževanja brez napake, nato produkcija.
- [x] **6.8 Stran za dele** od 24. 12. pregleda vse aktivne oglase. Prej je pokazala samo 96 najnovejših. Ko jih bo več tisoč, jo je smiselno prestaviti na iskanje v bazi.
- [ ] **6.9 Odpreti** dražbe, gume in dele ter katalog na carcommerce.net.

**Končano, ko:** je ena prava dražba zaključena z izdanim računom in se cene prve trgovine osvežujejo same.

## Faza 7: MojaNavtika kot samostojen portal

- [ ] **7.1 Domena** (vi). Znamka je MojaNavtika.si, domena `mojanavtika.si` pa v DNS ne obstaja. Registrirati in povezati po postopku v `infra/portals/README.md` ali spremeniti ime.
- [ ] **7.2 Videz in izrazi** (vi): barva glavnih gumbov, HIN namesto VIN, »Hotel za gume« v meniju. Bel napis na svetlo modrem, oranžnem in zelenem gumbu ima kontrast 2,5–2,8 : 1, priporočilo za dostopnost je 4,5 : 1.
- [ ] **7.3 Kontaktni obrazec** (zdaj je samo e-naslov) in samostojen izbris računa. Uporabnika, ki ima na MojaNavtiki oglas ali podjetje, portal zdaj pošlje na podporo (`server/src/routes/account.ts:22`).
- [ ] **7.4 Ponudba** (vi): prvi oglasi plovil, prvi prodajalci in marine.
- [ ] **7.5 Podjetja, plačila in dražbe za plovila,** ko so na CarCommerce preizkušeni.
- [ ] **7.6 Angleščina in šifranti** (Claude). Stranski filtri, napredno iskanje, oprema in zemljevid podjetij na MojaNavtiki ter stran prodajalca in strani dražb na obeh portalih imajo del napisov samo v slovenščini. Na seznamu motorjev manjkajo izdelovalci vkrmnih motorjev.

**Končano, ko:** portal teče na svoji domeni, ima prave oglase in ga lahko uporabnik uporablja brez podpore.

## Faza 8: Čiščenje, varnost in rast

- [ ] **8.1 Repozitorij:** 708 delovnih datotek (87 MB) v `scratch/`, stare skripte v korenu, podvojene datoteke SQL, koda, ki je nič ne uporablja (13 datotek v `src/`, med njimi `pages/home.js`, `lib/auth.js` in `lib/search.js`, stara postavitev v `src/pages/listing.js`, predloge `header`, `home`, `najem`, `advanced-search`, `advanced-search-auctions` in `advanced-search-rental` brez oznake portala v `public/views/`), zastarela dokumentacija iz časa Firebase, 16 delovnih dreves in 23 odprtih predlogov Dependabot, tudi za odstranjena paketa `firebase` in `resend`.
- [ ] **8.2 Knjižnice:** nova različica Sentry na strežniku (iz stare izvira vseh 22 zmernih varnostnih opozoril), nato Stripe in druge.
- [ ] **8.3 Varnost brskalnika:** ikone (Lucide), zemljevid (Leaflet) in knjižnici v administraciji s svojega strežnika, da brskalnik ne kliče tujih. Nato strožja pravila za skripte. Strežnik naj pri podrobnostih oglasa preveri še vrste vrednosti in ne samo velikosti.
- [ ] **8.4 Razdelitev največjih datotek,** npr. `src/pages/create-listing.js` s 5100 vrsticami.
- [ ] **8.5 Rast,** izbrana po podatkih o obisku: preverjanje VIN in HIN, zgodovina cen, skupne mape, potisna obvestila, predstavitvene strani trgovcev, financiranje.

---

## Odločitve

| Odločitev | Predlog | Brez nje stoji faza |
|---|---|---|
| Paket Railway | Hobby, še ta teden | vse, produkcija ugasne |
| Nabiralnik za `info@` | posredovanje prek Cloudflare | 0 |
| Kopija na GitHub Pages | ugasniti | 0 |
| Paket Supabase za produkcijo | plačljiv, z dnevnimi kopijami | 2 |
| Filtri in kraj brez podatkov v oglasu | dodati polja, po katerih kupci res iščejo, druge filtre odstraniti | 1 |
| Objava brez dražb, podjetij in uvoza cen | da | 2 |
| Trajanje oglasa | 60 dni, brezplačno podaljšanje | 3 |
| Naročila gum | odstraniti, če jih ne potrebuje nobeno pilotno podjetje | 4 |
| Najem avtomobilov | strani skriti, dokler obrazec ne pozna pogojev najema | 4 |
| Cene izpostavitev in paketov, meja 5 oglasov | mejo uveljaviti na strežniku | 5 |
| Neplačana premija | rok, opomnik, nato naslednji ponudnik | 6 |
| Vračilo stroška objave dražbe | samo ob preklicu ali napaki portala | 6 |
| Domena MojaNavtika | registrirati `mojanavtika.si`, če je prosta | 7 |
| Barva glavnih gumbov | temnejši odtenek iste barve | 7 |

## Vprašanja za pravnika in računovodjo

**Pravnik**

1. Ali so pogoji, politika zasebnosti in pravno obvestilo primerni za sedanji pilot z zasebnimi prodajalci?
2. Kaj morajo vsebovati pogoji za podjetja in katere podatke o trgovcu moramo preveriti in objaviti?
3. Dražbe: veljavnost pogodbe in podpisa, odstop potrošnika, neplačana premija, vračila, izmenjava kontaktov, hramba podpisov.
4. Koliko časa smemo hraniti klepet in kdaj ga sme pregledati moderator?
5. Ali za portal veljajo zahteve o dostopnosti spletnih storitev ali izjema za mikropodjetja?

**Računovodja ali davčni svetovalec**

1. Potrditev, da mora biti račun za plačilo s kartico prek Stripe davčno potrjen, in izbira storitve za to.
2. DDV in računi za strošek objave dražbe (49,99 € ali 54,98 €), 3 % premijo, izpostavitev in pakete.
3. Ali 3 % premija pri dražbah pomeni obveznost poročanja po DAC7 in katere podatke prodajalca potrebujemo?

## Česa nisem preveril

- Nastavitev in porabe v nadzornih ploščah Railway, Supabase, Cloudflare, Brevo in Stripe.
- Dostave potrditvene pošte na pravi naslov in prijave z novim Googlovim računom.
- Pravega plačila, uvoza iz prave trgovine in obremenitve produkcije.
- Portalov na fizičnem telefonu. Testi uporabljajo velikost telefonskega zaslona v brskalniku.
- Pravni in davčni zaključki so moje branje navodil in jih mora potrditi strokovnjak.

## Viri

- [Railway: paketi in cene](https://docs.railway.com/pricing/plans)
- [Railway: preizkusno obdobje in brezplačni paket](https://docs.railway.com/pricing/free-plan)
- [Supabase: cene in varnostne kopije](https://supabase.com/pricing)
- [FURS: zavezanec po zakonu o davčnem potrjevanju računov (2015), prosojnica 25](https://www.fu.gov.si/fileadmin/Internet/Nadzor/Podrocja/Davcne_blagajne_in_VKR/Opis/Davcne_blagajne_-_zavezanec_po_Zakonu_o_davcnem_potrjevanju_racunov_ZDavPR.pdf)
- [FURS: poročanje operaterjev platform (DAC7)](https://www.fu.gov.si/fileadmin/Internet/Nadzor/Podrocja/DAC7/Opis/Porocanje_operaterjev_platform.docx)
- [Vlada RS: zakon o izmenjavi e-računov](https://www.gov.si/novice/2025-10-23-drzavni-zbor-sprejel-zakon-o-izmenjavi-elektronskih-racunov-in-drugih-elektronskih-dokumentov/)
