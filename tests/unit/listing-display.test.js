import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { coverFirst, isBusinessListing, isMarineListing, savedListing, vehicleName } from '../../src/lib/listingDisplay.js';

test('Navtika accepts published vehicles, legacy vessels and motors only', () => {
    assert.ok(isMarineListing({ platform: 'navtika', itemType: 'vehicle' }));
    assert.ok(isMarineListing({ itemType: 'plovilo' }));
    assert.ok(isMarineListing({ itemType: 'motor' }));
    assert.ok(!isMarineListing({ platform: 'avto', itemType: 'vehicle' }));
    assert.ok(!isMarineListing({ platform: 'avto', itemType: 'motor' }));
    assert.ok(!isMarineListing({ platform: 'navtika', itemType: 'parts' }));
    assert.ok(!isMarineListing({ itemType: 'vehicle' }));
});

test('a name says the brand and the model once', () => {
    for (const [make, model, variant, name] of [
        ['Mercedes-Benz', 'GLC', 'GLC 220 d', 'Mercedes-Benz GLC 220 d'], ['Volvo', 'FH', 'FH 500', 'Volvo FH 500'], ['Tesla', 'Model S', 'Plaid', 'Tesla Model S Plaid'],
        ['Audi', 'A6', 'RS 6', 'Audi A6 RS 6'], ['Fiat', '500', '500C', 'Fiat 500C'], ['Bentley', 'Continental GT', 'GT V8', 'Bentley Continental GT V8'],
        ['VW', 'ID.3', 'ID.3', 'VW ID.3'], ['BMW', 'BMW X5', null, 'BMW X5'], ['Elan', '', undefined, 'Elan'], [undefined, undefined, undefined, ''],
    ]) assert.equal(vehicleName({ make, model, variant }), name);
});

test('no name in the catalogues loses its model or repeats a word next to itself', () => {
    const folder = new URL('../../public/json/', import.meta.url);
    const wrong = [];
    let checked = 0;
    for (const file of readdirSync(folder).filter(name => /^brands_models.*\.json$/.test(name))) {
        for (const [make, models] of Object.entries(JSON.parse(readFileSync(new URL(file, folder), 'utf8')))) {
            for (const [model, stored] of Object.entries(models)) {
                for (const item of ['', ...(Array.isArray(stored) ? stored : stored.variants)]) {
                    const variant = typeof item === 'string' ? item : item.trim;
                    const name = vehicleName({ make, model, variant }).toLowerCase();
                    const words = name.split(/\s+/);
                    if (variant) checked++;
                    if (!name.includes(model.toLowerCase().replace(`${make.toLowerCase()} `, '')) || words.some((word, index) => word === words[index + 1])) wrong.push([make, model, variant]);
                }
            }
        }
    }
    assert.deepEqual(wrong, []);
    assert.ok(checked > 5000, `${checked} variants`);
});

test('a business is told from a private seller in new listings and in samples', () => {
    assert.deepEqual([{ sellerType: 'business' }, { sellerType: 'dealer' }, { dealerDetails: {} }, { sellerType: 'private' }, {}].map(isBusinessListing), [true, true, true, false, false]);
});

test('a selected cover leads the gallery without reordering the stored draft', () => {
    const exterior = ['a', 'b', 'c'];
    assert.deepEqual(coverFirst({ images: { exterior }, coverIndex: 2 }), ['c', 'a', 'b']);
    assert.deepEqual(exterior, ['a', 'b', 'c']);
    assert.deepEqual(coverFirst({ images: exterior, coverIndex: 9 }), exterior);
    assert.deepEqual(coverFirst({}), []);
});

test('a saved listing keeps the price the buyer saw, the cover and a name', () => {
    const { savedAt, ...saved } = savedListing({ id: 7, title: '', make: 'Elan', model: 'Power 42', priceEur: 45900, salePriceEur: 39900, coverIndex: 1, images: { exterior: ['a.jpg', 'b.jpg'] } });
    assert.deepEqual(saved, { listingId: '7', title: 'Elan Power 42', price: 39900, priceEur: 39900, image: 'b.jpg' });
    assert.ok(Date.parse(savedAt));
    // A price on request is not known to the buyer.
    assert.equal(savedListing({ id: 7, title: 'Elan', priceEur: 45900, callForPrice: true }).priceEur, null);
});
