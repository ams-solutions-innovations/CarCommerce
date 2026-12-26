import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BOAT_FACTS, CONDITIONS } from '../../src/data/listingCategories.js';
import { extraFilters, matchesVessel, sortVessels } from '../../src/services/vesselSearch.js';

// Boats exactly as the listing form stores them.
const boat = (make, model, data) => ({
    platform: 'navtika', itemType: 'vehicle', category: 'colni', make, model, title: `${make} ${model}`, year: 2018, priceEur: 20000,
    condition: 'Rabljeno', engineHoursUsed: 100, sellerType: 'private', location: { country: 'SI', region: 'Gorenjska' }, ...data,
});
const boats = [
    boat('Bavaria', 'Sport 300', { subcategory: 'motorni-coln', bodyType: 'motorni-coln', fuel: 'Dizel', driveSystem: 'Stern Drive', engineBrand: 'Volvo Penta', engineCount: 2,
        hullMaterial: 'GRP (Stekloplastika)', lengthM: 9, beamM: 3, draughtM: 0.9, cabins: 2, berths: 4, powerKw: 220, engineHoursUsed: 400, priceEur: 90000 }),
    boat('Zodiac', 'Pro 5', { category: 'gumenjaki', subcategory: 'rib', bodyType: 'rib', fuel: 'Bencin', driveSystem: 'Izvenkrmni', engineBrand: 'Yamaha', engineCount: 1,
        hullMaterial: 'Hypalon', lengthM: 5, powerKw: 70, engineHoursUsed: 50, salePriceEur: 15000 }),
    boat('Elan', '210', { category: 'jadrnice', subcategory: 'jadrnica', bodyType: 'jadrnica', condition: 'Novo', fuel: 'Brez motorja', driveSystem: 'Jadra', engineCount: 1,
        hullMaterial: 'GRP (Stekloplastika)', lengthM: 6.5, beamM: 2.5, draughtM: 1.6, engineHoursUsed: null }),
    boat('Candela', 'C-8', { subcategory: 'motorni-coln', bodyType: 'motorni-coln', condition: 'Razstavno vozilo', fuel: 'Elektrika', driveSystem: 'Električni', engineCount: 1,
        hullMaterial: 'Aluminij', lengthM: 8.5, beamM: 2.5, draughtM: 0.5, powerKw: 45, engineHoursUsed: 0, sellerType: 'business', callForPrice: true, priceEur: 0 }),
    boat('Lagoon', '42', { category: 'jadrnice', bodyType: 'katamaran', isRental: true, rentalPricing: { perWeek: 4200 } }),
    boat('Jeanneau', '349', { entryType: 'auction' }),
];
const found = query => boats.filter(listing => matchesVessel(listing, new URLSearchParams(query))).map(({ make }) => make).join(' ');

test('every filter of the boat search finds what the seller entered', () => {
    const expected = {
        '': 'Bavaria Zodiac Elan Candela',
        'prodaja=1&najem=1': 'Bavaria Zodiac Elan Candela Lagoon',
        'najem=1': 'Lagoon',
        'cat=colni': 'Bavaria Candela',
        'cat=colni&vtype=motorni-coln': 'Bavaria Candela',
        'vtype=rib': 'Zodiac',
        'make=Zodiac,Elan': 'Zodiac Elan',
        'make=Elan&model=210': 'Elan',
        'fuel=Dizel,Bencin': 'Bavaria Zodiac',
        'fuel=Električni': 'Candela',
        'condition=Novo': 'Elan',
        'condition=Razstavno': 'Candela',
        'hull=Stekloplastika': 'Bavaria Elan',
        'hull=PVC': 'Zodiac',
        'engineMount=krmni': 'Bavaria',
        'engineMount=izvenkrmni': 'Zodiac',
        'engineMake=Yamaha': 'Zodiac',
        'engineHoursTo=100': 'Zodiac Elan Candela',
        'engineCount=2': 'Bavaria',
        'engineCount=1': 'Zodiac Candela',
        'powerFrom=90&powerTo=100': 'Zodiac',
        'lengthFrom=6&lengthTo=8,6': 'Elan Candela',
        'beamFrom=2.8': 'Bavaria',
        'draftTo=1': 'Bavaria Zodiac Candela',
        'berthsFrom=4': 'Bavaria',
        'sellerType=dealer': 'Candela',
        'region=Gorenjska': 'Bavaria Zodiac Elan Candela',
        'region=Hrvaška': '',
        'yearFrom=2019': '',
        'priceTo=16000': 'Zodiac',
        'priceFrom=20000': 'Bavaria Elan',
        'vehicles=[{"make":"Elan"},{"make":"Candela","model":"C-8"}]': 'Elan Candela',
        'excludedVehicles=[{"make":"Elan"}]': 'Bavaria Zodiac Candela',
        'vehicles=not json': 'Bavaria Zodiac Elan Candela',
    };
    for (const [query, makes] of Object.entries(expected)) assert.equal(found(query), makes, query || 'no filter');
});

test('what the seller answered about the type of vessel is what the filters read', () => {
    for (const fact of BOAT_FACTS) {
        const name = { ceCategory: 'ce', shaftLength: 'shaft', maxPersons: 'maxPersonsFrom' }[fact.key] || fact.key;
        const answer = fact.check ? true : fact.number ? 8 : fact.options[0][0];
        const query = new URLSearchParams({ [name]: fact.check ? '1' : String(answer) });
        const listing = { ...boats[0], fuel: 'Bencin', hullMaterial: '', [fact.key]: answer };
        assert.equal(matchesVessel(listing, query), true, `${fact.key} answered`);
        assert.equal(matchesVessel({ ...listing, [fact.key]: fact.check ? false : '' }, query), false, `${fact.key} not answered`);
    }
});

test('older listings that say it elsewhere are still found', () => {
    assert.equal(found('tubeMaterial=Hypalon'), 'Zodiac');
    assert.equal(found('stroke=električni'), 'Candela');
});

test('filters the sidebar cannot show are named, and can be taken off one by one', () => {
    assert.deepEqual(extraFilters(new URLSearchParams('ce=A,B&beamFrom=2.8')).map(({ label, rest }) => [label, rest]),
        [['Širina od (m): 2,8', ''], ['CE kategorija: A', 'B'], ['CE kategorija: B', 'A']]);
});

// Every choice of the boat search must be able to find something that the listing form can store.
const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const form = read('src/pages/create-listing.js');
const written = {
    fuel: ['Bencin', 'Dizel', 'Elektrika', 'Hibrid', 'Brez motorja', 'Bencin (4-taktni)', 'Bencin (2-taktni)', 'Električni'],
    driveSystem: ['Izvenkrmni', 'Notranji', 'Stern Drive', 'Saildrive', 'Potisnik', 'Električni', 'Jadra'],
    hullMaterial: ['GRP (Stekloplastika)', 'Aluminij', 'Les', 'Carbon', 'Jeklo', 'Guma (napihljivo)', 'PVC', 'Hypalon', 'Aluminij (RIB)', 'GRP (RIB)'],
    condition: CONDITIONS.map(([value]) => value),
    sellerType: ['private', 'business'],
    engineCount: [1, 2, 3, 4],
};

test('the choices tested here are the ones in the form', () => {
    for (const value of [...written.fuel, ...written.driveSystem, ...written.hullMaterial]) assert.ok(form.includes(`'${value}'`), value);
});

for (const view of ['advanced-search.navtika.html', 'oglasi.navtika.html']) {
    test(`every choice can find a listing: ${view}`, () => {
        const html = read(`public/views/${view}`);
        const answers = Object.entries({ ...written, ...Object.fromEntries(BOAT_FACTS.map(fact => [fact.key,
            fact.check ? [true] : fact.number ? [500] : fact.options.map(([value]) => value)])) });
        const stored = [
            ...answers.flatMap(([field, values]) => values.map(value => ({ ...boats[0], [field]: value }))),
            ...['SI', 'HR'].flatMap(country => [...html.matchAll(/<option value="([^"]+)"/g)].map(([, region]) => ({ ...boats[0], location: { country, region } }))),
        ];
        const choices = [];
        for (const [tag] of html.matchAll(/<input\b[^>]*type="(?:checkbox|radio)"[^>]*>/g)) {
            const name = tag.match(/\bname="([^"]+)"/)?.[1], value = tag.match(/\bvalue="([^"]*)"/)?.[1];
            if (name && value) choices.push([name, value]);
        }
        for (const [select] of html.matchAll(/<select\b[\s\S]*?<\/select>/g)) {
            const name = select.match(/\bname="([^"]+)"/)?.[1];
            if (['fuel', 'hull', 'engineMount', 'sellerType', 'region'].includes(name)) {
                for (const [, value] of select.matchAll(/<option value="([^"]+)"/g)) choices.push([name, value]);
            }
        }
        const vehicle = choices.filter(([name]) => !['prodaja', 'najem', 'sort', 'cat'].includes(name));
        assert.ok(vehicle.length > 10, `${vehicle.length} choices read`);
        const missing = vehicle.filter(([name, value]) => !stored.some(listing => matchesVessel(listing, new URLSearchParams({ [name]: value }))));
        assert.deepEqual(missing.map(choice => choice.join('=')), []);
    });
}

test('boats without a price or a length come last', () => {
    const order = name => sortVessels(boats.slice(0, 4), name).map(({ make }) => make).join(' ');
    assert.equal(order('price-asc'), 'Zodiac Elan Bavaria Candela');
    assert.equal(order('price-desc'), 'Bavaria Elan Zodiac Candela');
    assert.equal(order('length-asc'), 'Zodiac Elan Candela Bavaria');
    assert.equal(order('unknown'), 'Bavaria Zodiac Elan Candela');
});
