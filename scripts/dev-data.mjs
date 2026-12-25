// Marked test data for the dev database, so that auctions, rentals, businesses, tyres and
// parts have something to show. Production is never addressed here.
//
//   node scripts/dev-data.mjs add            adds the data, or starts over when it is there
//   node scripts/dev-data.mjs remove         removes it, with everything testers did on it
//   node scripts/dev-data.mjs add --print    prints the SQL and changes nothing
//
// Names and titles start with [DEV QA], IDs with the same digits. The accounts have no
// password and their .invalid addresses cannot exist, so nobody can sign in with them and
// the API sends them no mail. Add the data again when the auctions have ended.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const project = 'gakuvazmltztpevmbmih';
const [action, ...options] = process.argv.slice(2);
assert.ok(['add', 'remove'].includes(action), 'Use: node scripts/dev-data.mjs add|remove [--print]');

// The listing form's own code composes the listings. It expects a browser's storage.
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { draftProblems, listingBody } = await import('../src/lib/listingDraft.js');
const { SAMPLE_CATALOG } = await import('../src/data/sampleCatalog.js');
const { SERVICE_ICONS } = await import('../src/data/serviceIcons.js');

const prefix = 'de5a0000-0000-4000-8000-';
const id = (group, n) => prefix + String(group * 1000 + n).padStart(12, '0');
const label = '[DEV QA] ';

// ── Accounts and businesses ──────────────────────────────────────────────────
const accounts = [
  ['Avtohiša Vzorec', 'avtohisa'], ['Avtoservis Primer', 'servis'], ['Vulkanizerstvo Primer', 'vulkanizer'],
  ['Najem vozil Vzorec', 'najem'], ['Nega vozil Primer', 'nega'], ['Predelave vozil Primer', 'predelave'],
  ['Zasebni prodajalec', 'prodajalec'], ['Kupec ena', 'kupec1'], ['Kupec dva', 'kupec2'], ['Kupec tri', 'kupec3'],
].map(([name, mail], i) => ({ id: id(1, i + 1), name: label + name, email: `${mail}@dev-qa.invalid` }));
const [dealer, garage, tyreShop, rental, detailer, tuner, seller, ...buyers] = accounts;

// No Slovenian subscriber number starts with 0, so these numbers reach nobody.
const phone = area => `+386 ${area} 000 00 0${area}`;
const workdays = hours => Object.fromEntries(['monday', 'tuesday', 'wednesday', 'thursday', 'friday'].map(day => [day, hours]));
const service = (icon, name, priceType, price, minutes) => ({ icon, name, priceType, price, minutes });
const businesses = [
  { owner: dealer, role: 'dealer', types: ['dealer', 'service'], city: 'Ljubljana', area: 1, brands: 'Toyota, Mercedes-Benz, Porsche', cover: '/images/porsche.png',
    gallery: ['/images/rav4.png', '/images/audi.png', '/images/sprinter.png'], tagline: 'Nova in rabljena vozila', certifications: 'Izmišljeni certifikat',
    services: [service('sale', 'Testna vožnja', 'quote', null, 30), service('sale', 'Leasing in financiranje', 'quote', null, 45), service('maintenance', 'Redni servis', 'from', 129, 90)] },
  { owner: garage, role: 'mechanic', types: ['service'], city: 'Maribor', area: 2, brands: 'Volkswagen, Audi, Škoda', tagline: 'Servis in diagnostika',
    services: [service('oil-change', 'Menjava olja in filtra', 'from', 79, 45), service('brakes', 'Menjava zavornih ploščic', 'from', 95, 60), service('diagnostic', 'Računalniška diagnostika', 'fixed', 35, 30),
      service('inspection', 'Priprava na tehnični pregled', 'fixed', 40, 60), service('ac', 'Servis klime', 'quote', null, 60)] },
  { owner: tyreShop, role: 'vulcanizer', types: ['vulcanizer'], city: 'Celje', area: 3, brands: '', tagline: 'Gume, centriranje in hramba',
    services: [service('tire-change', 'Menjava gum s centriranjem', 'from', 40, 45), service('tire-storage', 'Hotel za gume', 'fixed', 35, null), service('tire-repair', 'Krpanje pnevmatike', 'from', 12, 20)] },
  { owner: rental, role: 'dealer', types: ['dealer'], city: 'Koper', area: 5, brands: '', cover: '/images/sprinter.png', tagline: 'Najem osebnih in dostavnih vozil',
    services: [service('rental', 'Najem vozila', 'from', 32, 30)] },
  { owner: detailer, role: 'detailing', types: ['detailing', 'carwash'], city: 'Kranj', area: 4, brands: '', tagline: 'Pranje in nega vozil',
    services: [service('wash', 'Ročno pranje', 'fixed', 25, 45), service('interior', 'Čiščenje notranjosti', 'from', 70, 120), service('ceramic', 'Keramična zaščita', 'quote', null, 480)] },
  { owner: tuner, role: 'tuner', types: ['tuner'], city: 'Novo mesto', area: 7, brands: 'BMW, Audi', tagline: 'Predelave in nastavitve',
    services: [service('engine', 'Programska nastavitev motorja', 'from', 290, 120), service('suspension', 'Nastavitev podvozja', 'quote', null, 180)] },
].map((business, i) => ({
  id: id(2, i + 1), owner: business.owner.id, name: business.owner.name, role: business.role, cover: business.cover,
  data: {
    businessTypes: business.types, brands: business.brands, certifications: business.certifications || '', tagline: business.tagline, gallery: business.gallery || [],
    description: 'Izmišljeno podjetje za preizkus portala. Storitev ni mogoče naročiti, telefonska številka in e-naslov ne obstajata.',
    location: { city: business.city }, contact: { address: 'Testna ulica 1', phone: phone(business.area), email: business.owner.email },
    workingHours: { ...workdays('08:00 - 17:00'), saturday: '08:00 - 12:00', sunday: 'Zaprto' },
  },
  services: business.services,
}));
const services = businesses.flatMap(business => business.services.map((item, i) => ({ ...item, provider: business.owner, order: i })))
  .map((item, i) => {
    const { icon, group } = SERVICE_ICONS.find(known => known.id === item.icon);
    return { ...item, id: id(3, i + 1), icon, iconId: item.icon, category: group };
  });
const reviews = [
  [0, 0, 5, 'prijazna predstavitev vozila.'], [0, 1, 4, 'vse po dogovoru.'], [1, 0, 5, 'hitro opravljen servis.'], [1, 1, 4, 'jasen račun.'],
  [1, 2, 3, 'na termin je bilo treba počakati.'], [2, 2, 5, 'gume zamenjane v pol ure.'], [4, 1, 4, 'avto je kot nov.'],
].map(([business, buyer, rating, comment], i) => ({ id: id(6, i + 1), business: businesses[business].id, author: buyers[buyer].id, rating, comment: 'Testna ocena: ' + comment, days: i + 2 }));

// ── Listings, as the form stores them ────────────────────────────────────────
const region = { [dealer.id]: 'Osrednjeslovenska', [tyreShop.id]: 'Savinjska', [rental.id]: 'Obalno-kraška', [seller.id]: 'Gorenjska' };
function compose(owner, draft, image) {
  const company = owner !== seller;
  const complete = {
    description: 'Testni oglas za dev okolje. Vozila ali izdelka ni mogoče kupiti ali najeti, podatki so izmišljeni.', condition: 'Rabljeno',
    sellerType: company ? 'business' : 'private', location: { country: 'SI', region: region[owner.id] },
    contact: { name: owner.name, ...(company ? { phone: phone(1), showPhone: true } : {}) }, ...draft,
  };
  assert.deepEqual(draftProblems(complete), [], `The form would refuse ${draft.make || draft.brand} ${draft.model || ''}`);
  const body = listingBody(complete, { exterior: image ? ['/images/' + image] : [], interior: [] }, owner.name);
  return { ...body, title: label + body.title };
}
const car = { category: 'avto', doorsCount: 5, seatsCount: 5, transmission: 'Avtomatski', emissionClass: 'Euro 6' };
const rav4 = { ...car, make: 'Toyota', model: 'RAV4', variant: 'Hybrid', bodyType: 'Terensko', fuel: 'Hibrid', hybridType: 'PetrolHybrid', driveType: 'AWD / 4x4', engineCc: 2487, powerKw: 163, color: 'Srebrna' };
const glc = { ...car, make: 'Mercedes-Benz', model: 'GLC', variant: 'GLC 220 d', bodyType: 'Terensko', fuel: 'Dizel', driveType: 'AWD / 4x4', engineCc: 1993, powerKw: 145, color: 'Bela' };
const sprinter = { ...car, category: 'gospodarska', make: 'Mercedes-Benz', model: 'Sprinter', variant: 'Sprinter 316', bodyType: 'Dostavna', fuel: 'Dizel', transmission: 'Ročni', driveType: 'RWD (zadnji)', engineCc: 1950, powerKw: 120, seatsCount: 3, color: 'Bela' };
const truck = { ...car, category: 'gospodarska', make: 'Volvo', model: 'FH', variant: 'FH 500', bodyType: 'Tovorna', fuel: 'Dizel', engineCc: 12777, powerKw: 368, doorsCount: 2, seatsCount: 2, color: 'Modra' };
const tesla = { ...car, make: 'Tesla', model: 'Model S', bodyType: 'Limuzina', fuel: 'Elektrika', driveType: 'AWD / 4x4', emissionClass: '', batteryKwh: 95, rangeKm: 600, color: 'Črna' };
const motorcycle = { category: 'moto', fuel: 'Petrol', transmission: 'Ročni', emissionClass: 'Euro 5' };
const gs = { ...motorcycle, make: 'BMW Motorrad', model: 'R 1250 GS', bodyType: 'Adventure', engineCc: 1254, powerKw: 100, color: 'Modra' };
const honda = { ...motorcycle, make: 'Honda', model: 'CB 650R', bodyType: 'NakedBike', engineCc: 649, powerKw: 70, color: 'Rdeča' };
const golf = { make: 'Volkswagen', model: 'Golf', yearFrom: 2013, yearTo: 2020 };

const sales = [
  [dealer, { ...rav4, year: 2023, mileageKm: 31500, priceEur: 36900, firstRegistration: '2023-04' }, 'rav4.png'],
  [dealer, { ...glc, year: 2024, mileageKm: 12800, priceEur: 62900, salePriceEur: 59900, firstRegistration: '2024-02' }, 'glc.avif'],
  [dealer, { ...sprinter, year: 2021, mileageKm: 98000, priceEur: 28900 }, 'sprinter.png'],
  [dealer, { ...truck, year: 2020, mileageKm: 412000, priceEur: 64500 }, 'volvo_fh.png'],
  [seller, { ...gs, year: 2021, mileageKm: 18400, priceEur: 16900, priceNegotiable: true }, 'bmw_gs.png'],
  [tyreShop, { itemType: 'tire', vehicleCategory: 'avto', brand: 'Michelin', tireSize: '205/55 R16', tireWidth: 205, tireAspect: 55, tireRim: 16, tireSeason: 'zimske', treadDepthMm: 6, dotYear: '2023', tireCount: 4, priceEur: 40 }],
  [tyreShop, { itemType: 'tire', vehicleCategory: 'avto', brand: 'Goodyear', tireSize: '225/45 R17', tireWidth: 225, tireAspect: 45, tireRim: 17, tireSeason: 'letne', treadDepthMm: 5, dotYear: '2022', tireCount: 4, priceEur: 35 }],
  [seller, { itemType: 'part', vehicleCategory: 'avto', brand: 'Bosch', partGroup: 'elektrika', partType: 'alternator', partTypeLabel: 'Alternator', vehicleApplication: golf, priceEur: 80 }],
  [seller, { itemType: 'part', vehicleCategory: 'avto', brand: 'Volkswagen', partGroup: 'kolesa_platisca', partType: 'platisca_alu', partTypeLabel: 'Alu platišča', vehicleApplication: golf, priceEur: 320 }],
  [seller, { itemType: 'oprema', vehicleCategory: 'moto', brand: 'Shoei', equipmentGroup: 'celade', equipmentType: 'integralna', equipmentTypeLabel: 'Integralna čelada', equipmentSize: 'M', priceEur: 190 }],
].map(([owner, draft, image]) => ({ owner, body: compose(owner, draft, image) }));

// The car form cannot offer a rental yet. The last column holds conditions that only the
// rental page knows, so that its cards and filters have something to work with.
const everything = { includedKmPerDay: 'unlimited', insuranceType: 'full', vignetteIncluded: true, crossBorderAllowed: true, additionalDriverIncluded: true };
const rentals = [
  [{ ...rav4, year: 2024 }, 'rav4.png', [59, 360, 300, 1], { includedKmPerDay: 200, vignetteIncluded: true, crossBorderAllowed: true }],
  [{ ...glc, year: 2024 }, 'glc.avif', [95, 590, 500, 2], everything],
  [{ ...sprinter, year: 2022 }, 'sprinter.png', [75, 450, 400, 1], { includedKmPerDay: 150 }],
  [{ ...tesla, year: 2023 }, 'tesla.png', [140, 880, 1000, 1], everything],
  [{ ...gs, year: 2023 }, 'bmw_gs.png', [89, 540, 800, 2], {}],
  [{ ...car, category: 'prosti-cas', make: 'Adria', model: 'Twin', variant: 'Twin 640 SP', bodyType: 'Avtodom', fuel: 'Dizel', transmission: 'Ročni', seatsCount: 4, year: 2022 }, null, [120, 770, 1000, 3], {}],
  [{ ...car, make: 'Renault', model: 'Clio', bodyType: 'Kombilimuzina', fuel: 'Petrol', transmission: 'Ročni', year: 2022 }, null, [32, 190, 0, 1], {}],
].map(([draft, image, [perDay, perWeek, deposit, minDays], conditions]) => {
  const body = compose(rental, { ...draft, listingType: 'rental', priceEur: perDay, rentalPricing: { perDay, perWeek, deposit, minDays } }, image);
  Object.assign(body.data.rentalPricing, conditions);
  return { owner: rental, body };
});
const itemTypes = { part: 'parts', tire: 'parts' };
const listings = [...sales, ...rentals].map(({ owner, body }, i) => ({
  ...body, id: id(4, i + 1), owner: owner.id, itemType: itemTypes[body.data.itemType] || body.data.itemType, days: i + 1,
}));

// `days` until the end, or for "prebid" until its live part.
const auctions = [
  { owner: seller, draft: { ...honda, year: 2021, mileageKm: 9400 }, image: 'honda_cb.png', type: 'live', start: 4500, cash: true, days: 3, bids: [4500, 4700, 4950] },
  { owner: dealer, draft: { ...car, make: 'Audi', model: 'A6', variant: 'RS 6', bodyType: 'Karavan', fuel: 'Petrol', driveType: 'AWD / 4x4', engineCc: 3996, powerKw: 441, year: 2022, mileageKm: 41000, color: 'Siva' },
    image: 'audi.png', type: 'live', start: 68000, days: 21, bids: [68000, 69500, 71000, 72250] },
  { owner: dealer, draft: { ...car, make: 'Porsche', model: '911', variant: 'GT3 RS', bodyType: 'Coupe', fuel: 'Petrol', driveType: 'RWD (zadnji)', engineCc: 3996, powerKw: 386, doorsCount: 2, seatsCount: 2, year: 2023, mileageKm: 5200, color: 'Srebrna' },
    image: 'porsche.png', type: 'prebid', start: 210000, days: 24, bids: [210000, 214000] },
  { owner: seller, draft: { ...tesla, variant: 'Plaid', year: 2022, mileageKm: 36000 }, image: 'tesla.png', type: 'silent', start: 52000, reserve: 58000, cash: true, days: 28, bids: [53000, 57500] },
  { owner: dealer, draft: { ...truck, year: 2019, mileageKm: 520000 }, image: 'volvo_fh.png', type: 'live', start: 45000, days: 35, bids: [] },
].map(({ owner, draft, image, type, start, reserve = null, cash = false, days, bids }, i) => {
  const { data, ...body } = compose(owner, { ...draft, entryType: 'auction', startPriceEur: start, priceEur: start }, image);
  return {
    id: id(5, i + 1), owner: owner.id, days, bids: bids.map((amount, n) => ({ amount, bidder: buyers[n % buyers.length].id })),
    listing: { ...body, platform: 'avto', data: { ...data, auctionDurationWeeks: 1, auctionType: type, auctionBinding: true, auctionCash: cash, startPriceEur: start } },
    terms: { type, startPrice: start, reservePrice: reserve, durationDays: 7, cashAllowed: cash, fee: 49.99, signature: { type: 'confirmed' } },
  };
});

// ── Price comparison: the sample catalogue with invented shops ───────────────
const catalog = SAMPLE_CATALOG.map((product, i) => ({
  id: id(7, i + 1), itemType: product.itemType, category: product.vehicleCategory, title: label + product.title, brand: product.brand, attributes: product.attributes,
  offers: product.offers.map((offer, n) => ({ ...offer, currency: 'EUR', shop: 'Testna trgovina ' + 'ABCD'[n], domain: 'example.com', url: 'https://example.com/' })),
}));

// ── SQL ──────────────────────────────────────────────────────────────────────
const removal = `
delete from public.parts_catalog where id::text like '${prefix}%';
delete from public.reviews where target_id::text like '${prefix}%';
delete from public.reports where listing_id::text like '${prefix}%' or target_id::text like '${prefix}%';
delete from auth.users where id::text like '${prefix}%';`;

const rows = JSON.stringify({ accounts, businesses, services, reviews, listings, auctions, catalog });
assert.ok(!rows.includes('$rows$'));
const addition = `
select set_config('dev_data.rows', $rows$${rows}$rows$, true) is not null as prepared;
create or replace function pg_temp.dev_rows(name text) returns setof jsonb language sql as $$
  select jsonb_array_elements(current_setting('dev_data.rows')::jsonb -> name) $$;

-- The empty texts are what the sign-in service itself stores; it cannot read null there.
insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', (r->>'id')::uuid, 'authenticated', 'authenticated', r->>'email', now(),
  '{"provider":"email","providers":["email"]}', jsonb_build_object('display_name', r->>'name'), now(), now(), '', '', '', ''
from pg_temp.dev_rows('accounts') r;

insert into public.businesses (id, owner_id, platform, name, role, tier, cover_url, data)
select (r->>'id')::uuid, (r->>'owner')::uuid, 'avto', r->>'name', r->>'role', 'verified', r->>'cover', r->'data' from pg_temp.dev_rows('businesses') r;

insert into public.services (id, provider_id, name, category, price_type, price, duration_min, icon, icon_id, sort_order)
select (r->>'id')::uuid, (r->>'provider')::uuid, r->>'name', r->>'category', r->>'priceType', (r->>'price')::numeric, (r->>'minutes')::integer,
  r->>'icon', r->>'iconId', (r->>'order')::integer from pg_temp.dev_rows('services') r;

insert into public.reviews (id, target_type, target_id, author_id, rating, comment, created_at)
select (r->>'id')::uuid, 'business', (r->>'business')::uuid, (r->>'author')::uuid, (r->>'rating')::integer, r->>'comment',
  now() - (r->>'days')::integer * interval '1 day' from pg_temp.dev_rows('reviews') r;

insert into public.parts_catalog (id, item_type, vehicle_category, title, brand, attributes, offers)
select (r->>'id')::uuid, r->>'itemType', r->>'category', r->>'title', r->>'brand', r->'attributes', r->'offers' from pg_temp.dev_rows('catalog') r;

insert into public.listings (id, owner_id, platform, item_type, title, description, brand, model, year, price, images, data, status, created_at)
select (r->>'id')::uuid, (r->>'owner')::uuid, 'avto', (r->>'itemType')::public.item_type_t, r->>'title', r->>'description', r->>'brand', r->>'model',
  (r->>'year')::integer, (r->>'price')::numeric, r->'images', r->'data', 'active', now() - (r->>'days')::integer * interval '1 day' from pg_temp.dev_rows('listings') r;

-- Auctions and bids go through the same functions as on the portal, the fee as a test payment.
do $$
declare
  r jsonb;
  b jsonb;
  auction uuid;
  finish timestamptz;
begin
  for r in select * from pg_temp.dev_rows('auctions') loop
    auction := (r->>'id')::uuid;
    perform public.create_auction((r->>'owner')::uuid, auction, r->'listing', r->'terms');
    perform public.test_auction_payment((r->>'owner')::uuid, auction, 'listing_fee');
    for b in select * from jsonb_array_elements(r->'bids') loop
      perform public.place_auction_bid((b->>'bidder')::uuid, auction, (b->>'amount')::numeric, true, '{"type":"confirmed"}', false);
    end loop;
    -- Started four days ago, and mostly longer than the 7 or 10 days a seller can choose.
    finish := now() + (r->>'days')::integer * interval '1 day';
    update public.auctions set starts_at = now() - interval '4 days', prebid_ends_at = case when auction_type = 'prebid' then finish end,
      ends_at = finish + case when auction_type = 'prebid' then interval '2 hours' else interval '0' end where id = auction returning ends_at into finish;
    update public.listings set data = data || jsonb_build_object('endsAt', finish), created_at = now() - interval '4 days' where id = auction;
    update public.bids set created_at = now() - interval '4 days' * (1 - n.place::numeric / (n.total + 1))
      from (select id, row_number() over (order by amount) as place, count(*) over () as total from public.bids where auction_id = auction) n where bids.id = n.id;
  end loop;
end $$;
drop function pg_temp.dev_rows(text);`;

const count = (name, table, column = 'id') => `'${name}', (select count(*) from ${table} where ${column}::text like '${prefix}%')`;
const sql = `begin;${removal}${action === 'add' ? addition : ''}
commit;
select json_build_object(${[count('accounts', 'auth.users'), count('businesses', 'public.businesses'), count('services', 'public.services'), count('listings', 'public.listings'),
    count('auctions', 'public.auctions'), count('bids', 'public.bids', 'auction_id'), count('catalog', 'public.parts_catalog'), count('reviews', 'public.reviews')].join(', ')}) as test_data;
`;

if (options.includes('--print')) {
  process.stdout.write(sql);
} else {
  const folder = mkdtempSync(join(tmpdir(), 'carcommerce-dev-data-'));
  const file = join(folder, 'dev-data.sql');
  try {
    writeFileSync(file, sql);
    const { status } = spawnSync(`supabase db query --linked --project-ref ${project} --file "${file}"`, { shell: true, stdio: ['ignore', 'inherit', 'inherit'] });
    assert.equal(status, 0, 'The dev database refused the data; nothing was changed');
  } finally {
    rmSync(folder, { recursive: true });
  }
}
