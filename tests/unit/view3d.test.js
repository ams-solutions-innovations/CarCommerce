import test from 'node:test';
import assert from 'node:assert/strict';
import { loadingOrder, nearestLoaded, withinPanorama } from '../../src/components/autohub/view3d.js';

test('every image is loaded once, a rough circle first', () => {
    for (const count of [2, 18, 35, 36]) {
        assert.deepEqual(loadingOrder(count).toSorted((a, b) => a - b), Array.from({ length: count }, (_, i) => i));
    }
    assert.deepEqual(loadingOrder(36).slice(0, 9), [0, 4, 8, 12, 16, 20, 24, 28, 32]);
});

test('the closest loaded image is found across the start of the circle', () => {
    const loaded = Array(36).fill(null);
    assert.equal(nearestLoaded(3, loaded), -1);
    loaded[0] = loaded[20] = {};
    assert.equal(nearestLoaded(35, loaded), 0);
    assert.equal(nearestLoaded(11, loaded), 20);
    assert.equal(nearestLoaded(9, loaded), 0);
    assert.equal(nearestLoaded(20, loaded), 20);
});

test('the view stays inside the captured part of the interior', () => {
    const degrees = value => value * 180 / Math.PI;
    const square = tilt => degrees(withinPanorama(tilt, Math.PI / 2, 100, 100, -70, 80));
    assert.ok(Math.abs(square(-2) - -25) < 1e-9);
    assert.ok(Math.abs(square(2) - 35) < 1e-9);
    assert.equal(square(0), 0);
    // A view higher than the panorama shows its middle.
    assert.ok(Math.abs(degrees(withinPanorama(1, Math.PI / 2, 100, 100, -20, 40)) - 10) < 1e-9);
});
