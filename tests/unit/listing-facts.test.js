import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    bodyTypeLabel, categoryFacts, conditionLabel, formatPrice, itemFacts, monthLabel, ownersLabel, priceLabel, priceTerms, rentalFacts, sameKind, sellerLabel, usageLabel,
} from '../../src/utils/listingFacts.js';

const spaced = text => text.replace(/\s/g, ' ');

test('a listing that states nothing gives no facts', async () => {
    for (const label of [conditionLabel, ownersLabel, usageLabel]) assert.equal(label({}), '', label.name);
    assert.equal(bodyTypeLabel(''), '');
    assert.equal(monthLabel(null), '');
    for (const rows of [rentalFacts, priceTerms, itemFacts]) assert.deepEqual(rows({}), [], rows.name);
    assert.deepEqual(await categoryFacts({ specs: null }), []);
});

test('a price is never shown as zero', () => {
    assert.equal(spaced(formatPrice(12900)), '12.900 €');
    assert.equal(formatPrice(0), 'Cena na vpogled');
    assert.equal(priceLabel({ priceEur: 12900, callForPrice: true }), 'Cena na vpogled');
    assert.equal(spaced(priceLabel({ priceEur: 12900, salePriceEur: 11900 })), '11.900 €');
    assert.equal(spaced(priceLabel({ priceEur: 45, isRental: true, rentalPricing: { perDay: 45 } })), '45 € / dan');
    assert.equal(spaced(priceLabel({ priceEur: 45, isRental: true, rentalPricing: { perDay: 45, perWeek: 270 } })), '270 € / teden');
    assert.deepEqual(priceTerms({ callForPrice: true, priceNegotiable: true, priceIsFinal: true }), []);
});

test('tyres are priced by the piece, with the price of all the seller has', () => {
    const tyres = { itemType: 'tire', priceEur: 40, tireCount: 4 };
    assert.equal(spaced(priceLabel(tyres)), '40 € / kos');
    assert.deepEqual(priceTerms({ ...tyres, priceNegotiable: true }).map(spaced), ['Komplet 4×: 160 €', 'Cena po dogovoru']);
    assert.deepEqual(priceTerms({ ...tyres, salePriceEur: 35, tireCount: 2 }).map(spaced), ['Komplet 2×: 70 €']);
    for (const other of [{ ...tyres, tireCount: 1 }, { ...tyres, tireCount: null }, { ...tyres, callForPrice: true }, { ...tyres, itemType: 'part' }]) assert.deepEqual(priceTerms(other), []);
    assert.equal(priceLabel({ ...tyres, callForPrice: true }), 'Cena na vpogled');
});

test('a card names a company, but not a private person', () => {
    const contact = { name: 'Avto Center' };
    assert.equal(sellerLabel({ sellerType: 'business', contact }), 'Avto Center');
    assert.equal(sellerLabel({ sellerType: 'dealer', dealerDetails: { companyName: 'Avtohiša d.o.o.' }, contact }), 'Avtohiša d.o.o.');
    assert.equal(sellerLabel({ sellerType: 'business' }), 'Podjetje');
    for (const sellerType of ['private', undefined]) assert.equal(sellerLabel({ sellerType, contact: { name: 'Ime Priimek' }, seller: 'Ime Priimek' }), 'Zasebni prodajalec');
});

test('a car is compared with vehicles and a tyre with tyres', () => {
    const [car, boat, old, tyre, part] = ['vehicle', 'plovilo', undefined, 'tire', 'part'].map(itemType => ({ itemType }));
    for (const [one, other] of [[car, old], [old, boat], [tyre, { ...tyre }]]) assert.ok(sameKind(one, other) && sameKind(other, one));
    for (const [one, other] of [[car, tyre], [tyre, part], [part, old]]) assert.ok(!sameKind(one, other) && !sameKind(other, one));
});

test('usage is stated in the unit of the vehicle', () => {
    assert.equal(usageLabel({ category: 'avto', mileageKm: 110000 }), '110.000 km');
    assert.equal(usageLabel({ category: 'mehanizacija', engineHours: 4200, mileageKm: 0 }), '4.200 h');
    assert.equal(usageLabel({ category: 'mehanizacija', mileageKm: 0 }), '');
    // A car from an older import: the field for the engine hours of a boat holds 0.
    assert.equal(usageLabel({ platform: 'avto', itemType: 'vehicle', category: 'avto', mileageKm: 84500, engineHoursUsed: 0 }), '84.500 km');
    const boat = { platform: 'navtika', itemType: 'vehicle', category: 'colni', mileageKm: 0 };
    assert.equal(usageLabel({ ...boat, engineHoursUsed: 0 }), '0 h');
    assert.equal(usageLabel({ ...boat, engineHoursUsed: null }), '');
    assert.equal(usageLabel({ itemType: 'tire', mileageKm: 0 }), '');
});

test('owners, rental terms and parts read as entered', () => {
    assert.deepEqual([1, 5, undefined].map(previousOwnersCount => ownersLabel({ previousOwnersCount })), ['1. lastnik', '5 ali več', '']);
    assert.deepEqual(rentalFacts({ isRental: true, rentalPricing: { perDay: null, perWeek: 4200, deposit: 0, minDays: 7 } }).map(row => row.map(value => spaced(String(value)))),
        [['Cena / teden', '4.200 €'], ['Varščina', '0 €'], ['Min. dni', '7']]);
    assert.deepEqual(itemFacts({ itemType: 'tire', tireSize: '205/55 R16', tireSeason: 'zimske', tireCount: 4, brand: 'Michelin' }).map(([, value]) => value),
        ['205/55 R16', 'Zimske', 4, 'Michelin']);
    assert.deepEqual(itemFacts({ itemType: 'part', partTypeLabel: 'Zavorni disk', vehicleApplication: { make: 'Audi', model: 'A4', yearFrom: 2008 } }).map(([, value]) => value),
        ['Zavorni disk', 'Audi A4 2008']);
});

// t(key, fallback) shows the Slovenian fallback on an English page when the key is missing.
test('the words around the facts exist in both languages', () => {
    const read = file => readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
    for (const [file, overlay] of [['src/utils/listingFacts.js', ''], ['src/data/listingCategories.js', ''], ['src/utils/boatUi.js', '.navtika']]) {
        const keys = [...new Set(read(file).match(/['"](?:ap|cl|gd|navtika|eq)_[a-z0-9_]+['"]/gi).map(key => key.slice(1, -1)))];
        for (const lang of ['sl', 'en']) {
            const words = { ...JSON.parse(read(`public/lang/${lang}.json`)), ...(overlay && JSON.parse(read(`public/lang/${lang}${overlay}.json`))) };
            assert.deepEqual(keys.filter(key => !words[key]), [], `${file} ${lang}`);
        }
    }
});
