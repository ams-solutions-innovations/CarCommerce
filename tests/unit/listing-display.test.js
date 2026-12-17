import test from 'node:test';
import assert from 'node:assert/strict';
import { coverFirst, isMarineListing } from '../../src/lib/listingDisplay.js';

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
