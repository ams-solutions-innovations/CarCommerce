import test from 'node:test';
import assert from 'node:assert/strict';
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

test('a filter no form field answers keeps the listings that do not mention it, and says so', () => {
    assert.equal(found('ce=A'), 'Bavaria Zodiac Elan Candela');
    assert.equal(matchesVessel({ ...boats[0], ceCategory: 'B' }, new URLSearchParams('ce=A')), false);
    assert.deepEqual(extraFilters(new URLSearchParams('ce=A,B&beamFrom=2.8')).map(({ label, rest, unasked }) => [label, rest, unasked]),
        [['Širina od (m): 2,8', '', false], ['CE kategorija: A', 'B', true], ['CE kategorija: B', 'A', true]]);
});

test('boats without a price or a length come last', () => {
    const order = name => sortVessels(boats.slice(0, 4), name).map(({ make }) => make).join(' ');
    assert.equal(order('price-asc'), 'Zodiac Elan Bavaria Candela');
    assert.equal(order('price-desc'), 'Bavaria Elan Zodiac Candela');
    assert.equal(order('length-asc'), 'Zodiac Elan Candela Bavaria');
    assert.equal(order('unknown'), 'Bavaria Zodiac Elan Candela');
});
