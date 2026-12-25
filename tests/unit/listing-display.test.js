import test from 'node:test';
import assert from 'node:assert/strict';
import { coverFirst, isMarineListing, savedListing } from '../../src/lib/listingDisplay.js';

test('Navtika accepts published vehicles, legacy vessels and motors only', () => {
    assert.ok(isMarineListing({ platform: 'navtika', itemType: 'vehicle' }));
    assert.ok(isMarineListing({ itemType: 'plovilo' }));
    assert.ok(isMarineListing({ itemType: 'motor' }));
    assert.ok(!isMarineListing({ platform: 'avto', itemType: 'vehicle' }));
    assert.ok(!isMarineListing({ platform: 'avto', itemType: 'motor' }));
    assert.ok(!isMarineListing({ platform: 'navtika', itemType: 'parts' }));
    assert.ok(!isMarineListing({ itemType: 'vehicle' }));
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
